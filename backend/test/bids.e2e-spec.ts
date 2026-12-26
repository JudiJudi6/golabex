import { setTimeout as delay } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { Client as DatabaseClient } from 'pg';
import type { Response } from 'supertest';
import { AfterCommit } from '../src/common/after-commit.js';
import type { AuctionStatus, Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAuction, HOUR_MS, MINUTE_MS } from './auction-helpers.js';
import { accessCookie, adminWithMfa, Client, eventsOf, MailCatcher, type SessionCookies, signedInAs, uniqueIp } from './auth-helpers.js';
import { createApp, errorOf, testConfig } from './create-app.js';
import { testDatabaseUrls } from './database.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type Member = { id: string; session: SessionCookies };
type PlacedBid = {
  bid: { id: string; amount: number; createdAt: string };
  auction: { currentPrice: number; bidCount: number; endsAt: string; minNextBid: number | null };
  myAlias: string;
  serverNow: string;
};
type PageOf<T> = { items: T[]; total: number; page: number; pageSize: number };
type HistoryItem = { bidderAlias: string; amount: number; createdAt: string };
type OwnBid = { auctionId: string; amount: number; isLeading: boolean; auctionStatus: string };

const placed = (response: Response) => response.body as PlacedBid;

describe('Bidding', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seller: Member;
  let mail: MailCatcher;

  beforeAll(async () => {
    app = await createApp(testConfig(), []);
    prisma = app.get(PrismaService);
    seller = await signedInAs(app, 'BREEDER');
  });

  beforeEach(() => {
    mail = new MailCatcher(app);
  });

  afterEach(async () => {
    await app.get(AfterCommit).drain();
    mail.fetchMock.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  const buyer = (): Promise<Member> => signedInAs(app, 'BUYER');
  const buyers = (count: number): Promise<Member[]> => Promise.all(Array.from({ length: count }, buyer));

  const auctionOf = (overrides: Partial<Prisma.AuctionUncheckedCreateInput> = {}): Promise<string> => createAuction(prisma, seller.id, overrides);

  const bid = (member: Member, auctionId: string, amount: unknown, client = new Client(app)) =>
    client.post(`/auctions/${auctionId}/bids`, { amount }, accessCookie(member.session));

  const auctionRow = (id: string) => prisma.auction.findUniqueOrThrow({ where: { id } });

  async function expectRejected(response: Response, code: string, status = 409): Promise<void> {
    expect({ status: response.status, code: errorOf(response).code }).toEqual({ status, code });
    await app.get(AfterCommit).drain();
  }

  async function whileLocked<T>(auctionId: string, holdMs: number, work: () => PromiseLike<T>): Promise<{ result: T; releasedAt: Date }> {
    let locked = (): void => undefined;
    const ready = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM auctions WHERE id = ${auctionId}::uuid FOR UPDATE`;
      locked();
      await delay(holdMs);
      const rows = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      return rows[0]?.now ?? new Date(Number.NaN);
    });
    await ready;
    const [result, releasedAt] = await Promise.all([work(), holder]);
    return { result, releasedAt };
  }

  describe('POST /auctions/:id/bids', () => {
    it('V22 accepts the starting price first and then requires the next step', async () => {
      const [first, second] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf();
      const opening = await bid(first, id, 5_000);
      expect(opening.status).toBe(201);
      expect(placed(opening)).toMatchObject({
        bid: { amount: 5_000 },
        auction: { currentPrice: 5_000, bidCount: 1, minNextBid: 5_500 },
        myAlias: 'Bidder 1',
      });
      const low = await bid(second, id, 5_499);
      await expectRejected(low, 'BID_TOO_LOW');
      expect(errorOf(low).details).toEqual({ minNextBid: 5_500 });
      expect(placed(await bid(second, id, 5_500))).toMatchObject({ auction: { currentPrice: 5_500, bidCount: 2 }, myAlias: 'Bidder 2' });
      expect(await auctionRow(id)).toMatchObject({ currentPrice: 5_500, bidCount: 2, highestBidderId: second.id });
    });

    it('V22 rejects the current leader, so a repeated submit never raises the own price', async () => {
      const member = await buyer();
      const id = await auctionOf();
      expect((await bid(member, id, 5_000)).status).toBe(201);
      await expectRejected(await bid(member, id, 5_500), 'ALREADY_LEADING');
      expect(await auctionRow(id)).toMatchObject({ currentPrice: 5_000, bidCount: 1 });
    });

    it('V22 rejects a bid on the own auction', async () => {
      const id = await auctionOf();
      await expectRejected(await bid(seller, id, 5_000), 'OWN_AUCTION');
      expect(await prisma.bid.count({ where: { auctionId: id } })).toBe(0);
    });

    it('V22 rejects an administrator and an anonymous visitor', async () => {
      const admin = await adminWithMfa(app);
      const id = await auctionOf();
      await expectRejected(await bid(admin, id, 5_000), 'FORBIDDEN', 403);
      const anonymous = await new Client(app).post(`/auctions/${id}/bids`, { amount: 5_000 });
      await expectRejected(anonymous, 'UNAUTHENTICATED', 401);
    });

    it('V22 rejects a bid above ten times the price and names the maximum', async () => {
      const member = await buyer();
      const id = await auctionOf();
      const response = await bid(member, id, 50_001);
      await expectRejected(response, 'BID_TOO_HIGH');
      expect(errorOf(response).details).toEqual({ maxBid: 50_000 });
      expect((await bid(member, id, 50_000)).status).toBe(201);
    });

    it('V22 rejects a bid after the end and on an auction that is no longer active', async () => {
      const member = await buyer();
      const ended = await auctionOf({ endsAt: new Date(Date.now() - 1_000) });
      await expectRejected(await bid(member, ended, 5_000), 'AUCTION_ENDED');
      const closed = await auctionOf({ status: 'ENDED_NO_BIDS', endsAt: new Date(Date.now() - 1_000) });
      await expectRejected(await bid(member, closed, 5_000), 'AUCTION_NOT_ACTIVE');
    });

    it.each<AuctionStatus>(['DRAFT', 'BLOCKED', 'CANCELLED'])('VE13 answers 404 for a bid on a %s auction', async (status) => {
      const member = await buyer();
      await expectRejected(await bid(member, await auctionOf({ status }), 5_000), 'NOT_FOUND', 404);
    });

    it('VE13 answers 404 for an unknown auction and 400 for a malformed id', async () => {
      const member = await buyer();
      await expectRejected(await bid(member, UNKNOWN_ID, 5_000), 'NOT_FOUND', 404);
      await expectRejected(await bid(member, 'not-a-uuid', 5_000), 'VALIDATION_FAILED', 400);
    });

    it('VE05 accepts the largest amount and rejects one grosz more', async () => {
      const [first, second] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf({ startingPrice: 99_999_999, currentPrice: 99_999_999 });
      await expectRejected(await bid(first, id, 100_000_000), 'VALIDATION_FAILED', 400);
      const top = await bid(first, id, 99_999_999);
      expect(top.status).toBe(201);
      expect(placed(top).auction.minNextBid).toBeNull();
      await expectRejected(await bid(second, id, 99_999_999), 'BID_TOO_HIGH');
    });

    it('V22 rejects amounts that are not positive whole numbers and unknown fields', async () => {
      const member = await buyer();
      const id = await auctionOf();
      for (const amount of [0, -5_000, 5_000.5, '5000', null]) {
        await expectRejected(await bid(member, id, amount), 'VALIDATION_FAILED', 400);
      }
      const extra = await new Client(app).post(`/auctions/${id}/bids`, { amount: 5_000, bidderId: seller.id }, accessCookie(member.session));
      await expectRejected(extra, 'VALIDATION_FAILED', 400);
      expect(await prisma.bid.count({ where: { auctionId: id } })).toBe(0);
    });

    it('V23 extends the end to two minutes after a late bid and leaves an early bid alone', async () => {
      const [first, second] = (await buyers(2)) as [Member, Member];
      const late = await auctionOf({ endsAt: new Date(Date.now() + MINUTE_MS) });
      const response = placed(await bid(first, late, 5_000));
      expect(Date.parse(response.auction.endsAt) - Date.parse(response.bid.createdAt)).toBe(2 * MINUTE_MS);
      expect((await auctionRow(late)).endsAt?.toISOString()).toBe(response.auction.endsAt);
      const endsAt = new Date(Date.now() + 5 * MINUTE_MS);
      const early = await auctionOf({ endsAt });
      expect(placed(await bid(second, early, 5_000)).auction.endsAt).toBe(endsAt.toISOString());
    });

    it('VE01 rejects a bid that acquired the lock after ends_at', async () => {
      const member = await buyer();
      const id = await auctionOf({ endsAt: new Date(Date.now() + 700) });
      const { result: response } = await whileLocked(id, 1_200, () => bid(member, id, 5_000).then((answer) => answer));
      await expectRejected(response, 'AUCTION_ENDED');
      expect(await auctionRow(id)).toMatchObject({ bidCount: 0, highestBidId: null });
    });

    it('VE01 rolls the bid back when the auction ends between the time check and the update', async () => {
      const member = await buyer();
      const id = await auctionOf({ endsAt: new Date(Date.now() + 700) });
      const blocker = new DatabaseClient({ connectionString: testDatabaseUrls().migratorUrl });
      await blocker.connect();
      await blocker.query('BEGIN');
      await blocker.query('LOCK TABLE bids IN SHARE MODE');
      const pending = bid(member, id, 5_000).then((answer) => answer);
      await delay(1_200);
      await blocker.query('COMMIT');
      await blocker.end();
      await expectRejected(await pending, 'AUCTION_ENDED');
      expect(await prisma.bid.count({ where: { auctionId: id } })).toBe(0);
      expect(await auctionRow(id)).toMatchObject({ bidCount: 0, highestBidId: null, status: 'ACTIVE' });
    });

    it('VE01 stamps a bid that waited for the lock with the time after the wait', async () => {
      const member = await buyer();
      const id = await auctionOf();
      const { result, releasedAt } = await whileLocked(id, 500, () => bid(member, id, 5_000).then((answer) => answer));
      expect(result.status).toBe(201);
      expect(Date.parse(placed(result).bid.createdAt)).toBeGreaterThanOrEqual(releasedAt.getTime());
    });

    it('VX20 answers 503 with Retry-After when the lock is not released in time', async () => {
      const member = await buyer();
      const id = await auctionOf();
      const { result: response } = await whileLocked(id, 3_000, () => bid(member, id, 5_000).then((answer) => answer));
      await expectRejected(response, 'SERVICE_BUSY', 503);
      expect(response.headers['retry-after']).toBe('5');
      expect(await prisma.bid.count({ where: { auctionId: id } })).toBe(0);
    });

    it('V24 keeps the auction consistent under 20 parallel bids', async () => {
      const members = await buyers(20);
      const id = await auctionOf();
      const responses = await Promise.all(members.map((member, index) => bid(member, id, 5_000 + index * 500)));
      await expectConsistent(id, responses);
    });

    it('VE22 keeps the auction consistent when 20 bids wait for the lock near the end', async () => {
      const members = await buyers(20);
      const id = await auctionOf({ endsAt: new Date(Date.now() + 1_500) });
      const { result: responses } = await whileLocked(id, 400, () => Promise.all(members.map((member, index) => bid(member, id, 5_000 + index * 500))));
      await expectConsistent(id, responses);
    });

    async function expectConsistent(auctionId: string, responses: Response[]): Promise<void> {
      expect(responses.filter((response) => ![201, 409].includes(response.status)).map((response) => response.status)).toEqual([]);
      const accepted = responses.filter((response) => response.status === 201).map((response) => placed(response).bid);
      expect(accepted.length).toBeGreaterThan(0);
      const rows = await prisma.bid.findMany({ where: { auctionId }, orderBy: { amount: 'asc' } });
      const auction = await auctionRow(auctionId);
      expect(rows).toHaveLength(accepted.length);
      expect(auction).toMatchObject({ bidCount: rows.length, currentPrice: rows.at(-1)?.amount, highestBidId: rows.at(-1)?.id });
      const times = rows.map((row) => row.createdAt.getTime());
      expect(times).toEqual([...times].sort((left, right) => left - right));
    }

    it('VE32 rejects a bid from an account blocked after the session check', async () => {
      const member = await buyer();
      const id = await auctionOf();
      let locked = (): void => undefined;
      const ready = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const blocking = prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: member.id }, data: { status: 'BLOCKED' } });
        locked();
        await delay(600);
      });
      await ready;
      const [response] = await Promise.all([bid(member, id, 5_000).then((answer) => answer), blocking]);
      await expectRejected(response, 'UNAUTHENTICATED', 401);
      expect(await prisma.bid.count({ where: { auctionId: id } })).toBe(0);
    });

    it('VE10 limits bids per user and not per shared address', async () => {
      const [first, second] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf();
      const shared = new Client(app, uniqueIp());
      for (let attempt = 0; attempt < 10; attempt += 1) {
        expect((await bid(first, id, 1, shared)).status).toBe(409);
      }
      const limited = await bid(first, id, 5_000, shared);
      await expectRejected(limited, 'TOO_MANY_REQUESTS', 429);
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      expect((await bid(second, id, 5_000, shared)).status).toBe(201);
    });

    it('V22 records a rejected bid and raises the severity from the 20th in 10 minutes', async () => {
      const member = await buyer();
      const id = await auctionOf();
      await expectRejected(await bid(member, id, 1), 'BID_TOO_LOW');
      const [event] = await eventsOf(app, { userId: member.id, type: 'BID_REJECTED' });
      expect(event).toMatchObject({ severity: 'INFO', details: { code: 'BID_TOO_LOW', auctionId: id, amount: 1 } });
      await prisma.securityEvent.createMany({
        data: Array.from({ length: 18 }, () => ({ type: 'BID_REJECTED', severity: 'INFO' as const, userId: member.id })),
      });
      await expectRejected(await bid(member, id, 1), 'BID_TOO_LOW');
      expect((await eventsOf(app, { userId: member.id, type: 'BID_REJECTED' })).at(-1)?.severity).toBe('WARN');
    });
  });

  describe('after an accepted bid', () => {
    const suspicions = async (member: Member, auctionId: string) =>
      (await eventsOf(app, { userId: member.id, type: 'SUSPICIOUS_BID' }))
        .map((event) => event.details as { rule: string; auctionId: string })
        .filter((details) => details.auctionId === auctionId)
        .map((details) => details.rule);

    const emailOf = async (member: Member) => (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).email;

    it('VE14 tells only the previous leader about the higher bid', async () => {
      const [first, second] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf({ title: 'Blue <b>homer</b>' });
      await bid(first, id, 5_000);
      expect(await mail.sent()).toEqual([]);
      await bid(second, id, 5_500);
      const sent = await mail.sent();
      expect(sent.map(({ to }) => to)).toEqual([await emailOf(first)]);
      expect(sent[0]?.subject).toBe('You have been outbid on GolabEx');
      expect(sent[0]?.text).toContain('55.00 PLN');
      expect(sent[0]?.text).toContain(`/auctions/${id}`);
      expect(JSON.stringify(mail.fetchMock.mock.calls)).toContain('&lt;b&gt;homer');
    });

    it('VE14 sends nothing for a rejected bid and keeps the accepted bid when the mail fails', async () => {
      const [first, second] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf();
      await bid(first, id, 5_000);
      await expectRejected(await bid(second, id, 5_499), 'BID_TOO_LOW');
      expect(await mail.sent()).toEqual([]);
      mail.fetchMock.mockRejectedValue(new Error('mail server is down'));
      expect((await bid(second, id, 5_500)).status).toBe(201);
      expect(await auctionRow(id)).toMatchObject({ currentPrice: 5_500, highestBidderId: second.id });
    });

    it('VX21 records a bid from the address of the seller session once per auction', async () => {
      const [member, rival] = (await buyers(2)) as [Member, Member];
      const shared = new Client(app, uniqueIp());
      const session = await prisma.session.findFirstOrThrow({ where: { userId: seller.id } });
      await prisma.session.update({ where: { id: session.id }, data: { ip: shared.ip } });
      const [first, second] = [await auctionOf(), await auctionOf()];
      expect((await bid(member, first, 5_000, shared)).status).toBe(201);
      await app.get(AfterCommit).drain();
      expect(await suspicions(member, first)).toEqual(['shared_ip']);
      await bid(rival, first, 5_500);
      await bid(member, first, 6_000, shared);
      await bid(member, second, 5_000, shared);
      await app.get(AfterCommit).drain();
      expect((await suspicions(member, first)).filter((rule) => rule === 'shared_ip')).toHaveLength(1);
      expect(await suspicions(member, second)).toContain('shared_ip');
      expect(await suspicions(rival, first)).toEqual([]);
    });

    it('VX21 records a new account from its third bid on one seller and not an older account', async () => {
      const [fresh, older] = (await buyers(2)) as [Member, Member];
      await prisma.user.update({ where: { id: older.id }, data: { createdAt: new Date(Date.now() - 48 * HOUR_MS) } });
      const id = await auctionOf();
      for (const [index, member] of [fresh, older, fresh, older, fresh, older].entries()) {
        expect((await bid(member, id, 5_000 + index * 500)).status).toBe(201);
        await app.get(AfterCommit).drain();
        expect(await suspicions(fresh, id)).toEqual(index < 4 ? [] : ['new_account']);
      }
      expect(await suspicions(older, id)).toEqual([]);
    });

    it('VX21 records an account that bids mostly on one seller from its fifth bid', async () => {
      const [member, rival] = (await buyers(2)) as [Member, Member];
      await prisma.user.update({ where: { id: member.id }, data: { createdAt: new Date(Date.now() - 48 * HOUR_MS) } });
      const id = await auctionOf();
      for (let round = 0; round < 5; round += 1) {
        await bid(member, id, 5_000 + round * 1_000);
        await app.get(AfterCommit).drain();
        expect(await suspicions(member, id)).toEqual(round < 4 ? [] : ['seller_focus']);
        await bid(rival, id, 5_500 + round * 1_000);
      }
    });
  });

  describe('GET /auctions/:id/bids', () => {
    it('V03 shows aliases by first bid, highest first, without any bidder data', async () => {
      const [first, second] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf();
      await bid(first, id, 5_000);
      await bid(second, id, 5_500);
      await bid(first, id, 6_000);
      const response = await new Client(app).get(`/auctions/${id}/bids`);
      expect(response.status).toBe(200);
      const page = response.body as PageOf<HistoryItem>;
      expect(page).toMatchObject({ page: 1, total: 3 });
      expect(page.items.map(({ bidderAlias, amount }) => [bidderAlias, amount])).toEqual([
        ['Bidder 1', 6_000],
        ['Bidder 2', 5_500],
        ['Bidder 1', 5_000],
      ]);
      expect(page.items.every((item) => Object.keys(item).sort().join() === 'amount,bidderAlias,createdAt')).toBe(true);
      expect(response.text).not.toContain(first.id);
    });

    it('V03 returns the own alias on the auction page only to the bidder', async () => {
      const [member, other] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf();
      await bid(member, id, 5_000);
      const aliasFor = async (cookies: Record<string, string>) =>
        ((await new Client(app).get(`/auctions/${id}`, cookies)).body as { myAlias: string | null }).myAlias;
      expect(await aliasFor(accessCookie(member.session))).toBe('Bidder 1');
      expect(await aliasFor(accessCookie(other.session))).toBeNull();
      expect(await aliasFor({})).toBeNull();
    });

    it.each<AuctionStatus>(['DRAFT', 'BLOCKED', 'CANCELLED'])('VE13 hides the history of a %s auction from others', async (status) => {
      const id = await auctionOf({ status });
      const member = await buyer();
      await expectRejected(await new Client(app).get(`/auctions/${id}/bids`), 'NOT_FOUND', 404);
      await expectRejected(await new Client(app).get(`/auctions/${id}/bids`, accessCookie(member.session)), 'NOT_FOUND', 404);
      expect((await new Client(app).get(`/auctions/${id}/bids`, accessCookie(seller.session))).status).toBe(200);
    });
  });

  describe('GET /account/bids', () => {
    it('V03 lists only the own bids and marks the leading one', async () => {
      const [member, rival] = (await buyers(2)) as [Member, Member];
      const lost = await auctionOf();
      const leading = await auctionOf();
      await bid(member, lost, 5_000);
      await bid(rival, lost, 5_500);
      await bid(member, leading, 5_000);
      const response = await new Client(app).get('/account/bids', accessCookie(member.session));
      expect(response.status).toBe(200);
      const page = response.body as PageOf<OwnBid>;
      expect(page.total).toBe(2);
      expect(page.items.map(({ auctionId, isLeading }) => [auctionId, isLeading])).toEqual([
        [leading, true],
        [lost, false],
      ]);
    });

    it('VX08 tells the winner that the payment is missing and the outbid bidder only that the auction ended', async () => {
      const [winner, outbid] = (await buyers(2)) as [Member, Member];
      const id = await auctionOf();
      await bid(outbid, id, 5_000);
      await bid(winner, id, 5_500);
      await prisma.auction.update({ where: { id }, data: { status: 'UNPAID', endsAt: new Date(Date.now() - 1_000) } });
      const statusFor = async (member: Member) => {
        const response = await new Client(app).get('/account/bids', accessCookie(member.session));
        return (response.body as PageOf<OwnBid>).items.map((item) => item.auctionStatus);
      };
      expect(await statusFor(winner)).toEqual(['UNPAID']);
      expect(await statusFor(outbid)).toEqual(['ENDED']);
    });

    it('V03 rejects an anonymous visitor and an administrator', async () => {
      const admin = await adminWithMfa(app);
      await expectRejected(await new Client(app).get('/account/bids'), 'UNAUTHENTICATED', 401);
      await expectRejected(await new Client(app).get('/account/bids', accessCookie(admin.session)), 'FORBIDDEN', 403);
    });
  });
});
