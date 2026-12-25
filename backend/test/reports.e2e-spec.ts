import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
import { AfterCommit } from '../src/common/after-commit.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAuction } from './auction-helpers.js';
import { accessCookie, adminWithMfa, Client, eventsOf, MailCatcher, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, testConfig } from './create-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const DETAILS = 'The ring in the photo has a different number.';
const NOTE = 'Ring number confirmed as fake';

type Account = { id: string; email: string; session: SessionCookies };

const outcomeOf = (response: Response) => ({
  status: response.status,
  code: (response.body as { error?: { code: string } }).error?.code,
});

describe('Auction reports', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: MailCatcher;
  let admin: Account;
  let seller: Account;
  let buyer: Account;

  beforeAll(async () => {
    app = await createApp(testConfig(), []);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    mail = new MailCatcher(app);
    [admin, seller, buyer] = await Promise.all([adminWithMfa(app), signedInAs(app, 'BREEDER'), signedInAs(app, 'BUYER')]);
  });

  afterEach(async () => {
    await app.get(AfterCommit).drain();
    mail.fetchMock.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  const report = (auctionId: string, user: Account = buyer, body: object = { reason: 'FAKE_RING', details: DETAILS }) =>
    new Client(app).post(`/auctions/${auctionId}/reports`, body, accessCookie(user.session));

  const reported = async (auctionId: string, user: Account = buyer): Promise<string> => {
    const response = await report(auctionId, user);
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  };

  const resolve = (reportId: string, action: unknown, note: unknown = NOTE, session = admin.session) =>
    new Client(app).post(`/admin/reports/${reportId}/resolve`, { action, note }, accessCookie(session));

  const statusesOf = async (auctionId: string) => {
    const reports = await prisma.report.findMany({ where: { auctionId }, orderBy: { createdAt: 'asc' } });
    return reports.map(({ status }) => status);
  };

  describe('create', () => {
    it('VE41 stores one open report for a user and an auction', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      const response = await report(auctionId);
      expect(response.status).toBe(201);
      expect(Object.keys(response.body as object).sort()).toEqual(['createdAt', 'id', 'status']);
      expect(outcomeOf(await report(auctionId, buyer, { reason: 'FRAUD' }))).toEqual({ status: 409, code: 'REPORT_OPEN' });
      expect((await report(auctionId, await signedInAs(app, 'BREEDER'), { reason: 'FRAUD' })).status).toBe(201);
      expect(await prisma.report.findFirst({ where: { auctionId, reporterId: buyer.id } })).toMatchObject({ reason: 'FAKE_RING', details: DETAILS });
    });

    it('VE41 keeps one report when the same user sends two at once', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      const responses = await Promise.all([report(auctionId), report(auctionId)]);
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await statusesOf(auctionId)).toEqual(['OPEN']);
    });

    it('VE41 refuses a report of the own auction', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      expect(outcomeOf(await report(auctionId, seller))).toEqual({ status: 409, code: 'OWN_AUCTION' });
    });

    it('VE41 answers 404 for auctions the user cannot see', async () => {
      const hidden = await Promise.all((['DRAFT', 'BLOCKED', 'CANCELLED'] as const).map((status) => createAuction(prisma, seller.id, { status })));
      for (const auctionId of [...hidden, UNKNOWN_ID]) {
        expect(outcomeOf(await report(auctionId))).toEqual({ status: 404, code: 'NOT_FOUND' });
      }
      expect((await report('not-a-uuid')).status).toBe(400);
    });

    it('V02 refuses guests and admins', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      expect((await new Client(app).post(`/auctions/${auctionId}/reports`, { reason: 'FRAUD' })).status).toBe(401);
      expect((await report(auctionId, admin)).status).toBe(403);
      expect(await statusesOf(auctionId)).toEqual([]);
    });

    it.each([
      {},
      { reason: 'SPAM' },
      { reason: 'OTHER' },
      { reason: 'OTHER', details: null },
      { reason: 'FRAUD', details: 'short' },
      { reason: 'FRAUD', details: 'x'.repeat(1001) },
      { reason: 'FRAUD', details: 'control\u0000character' },
      { reason: 'FRAUD', reporterId: UNKNOWN_ID },
      { reason: 'FRAUD', status: 'DISMISSED' },
    ])('VE41 rejects the body %j', async (body) => {
      const auctionId = await createAuction(prisma, seller.id);
      expect(outcomeOf(await report(auctionId, buyer, body))).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    });

    it('VE41 stops the 11th report of one user in a day', async () => {
      const auctions = await Promise.all(Array.from({ length: 11 }, () => createAuction(prisma, seller.id)));
      const statuses: number[] = [];
      for (const auctionId of auctions) {
        statuses.push((await report(auctionId, buyer, { reason: 'FRAUD' })).status);
      }
      expect(statuses).toEqual([...Array<number>(10).fill(201), 429]);
      expect((await report(auctions[10] ?? '', await signedInAs(app, 'BUYER'), { reason: 'FRAUD' })).status).toBe(201);
    });
  });

  describe('resolve', () => {
    it('VE42 dismisses one report and leaves the auction and other reports alone', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      const reportId = await reported(auctionId);
      await reported(auctionId, await signedInAs(app, 'BUYER'));
      const response = await resolve(reportId, 'DISMISS');
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: reportId,
        status: 'DISMISSED',
        resolutionNote: NOTE,
        auction: { id: auctionId, status: 'ACTIVE' },
        reporter: { id: buyer.id },
        resolvedBy: { id: admin.id },
      });
      expect(JSON.stringify(response.body)).not.toContain(buyer.email);
      expect(await statusesOf(auctionId)).toEqual(['DISMISSED', 'OPEN']);
      expect((await mail.sent()).filter(({ to }) => to === seller.email)).toEqual([]);
      expect((await eventsOf(app, { userId: admin.id, type: 'ADMIN_ACTION' })).map(({ details }) => details)).toEqual([
        { action: 'resolve_report', reportId, auctionId, resolution: 'DISMISS', note: NOTE },
      ]);
      expect((await report(auctionId)).status).toBe(201);
    });

    it('VE42 blocks the auction, closes every open report and never names the reporter to the seller', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      const reportId = await reported(auctionId);
      await reported(auctionId, await signedInAs(app, 'BUYER'));
      const response = await resolve(reportId, 'BLOCK_AUCTION');
      expect(response.body).toMatchObject({ status: 'ACTION_TAKEN', auction: { status: 'BLOCKED' } });
      expect(await statusesOf(auctionId)).toEqual(['ACTION_TAKEN', 'ACTION_TAKEN']);
      const [toSeller] = (await mail.sent()).filter(({ to }) => to === seller.email);
      const seen = await new Client(app).get(`/auctions/${auctionId}`, accessCookie(seller.session));
      expect(seen.body).toMatchObject({ blockedReason: NOTE });
      expect(toSeller?.text).toContain(NOTE);
      for (const text of [JSON.stringify(seen.body), toSeller?.text ?? '']) {
        expect(text).not.toContain(buyer.id);
        expect(text).not.toContain(DETAILS);
        expect(text.toLowerCase()).not.toContain('report');
      }
      expect((await eventsOf(app, { userId: admin.id, type: 'ADMIN_ACTION' })).map(({ details }) => (details as { action: string }).action).sort()).toEqual([
        'block_auction',
        'resolve_report',
      ]);
    });

    it('VE42 lets exactly one of two decisions win', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      const reportId = await reported(auctionId);
      const outcomes = (await Promise.all([resolve(reportId, 'DISMISS'), resolve(reportId, 'BLOCK_AUCTION')])).map(outcomeOf);
      expect(outcomes.filter(({ status }) => status === 200)).toHaveLength(1);
      expect(outcomes).toContainEqual({ status: 409, code: 'REPORT_NOT_OPEN' });
      const { status } = await prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
      expect([status, ...(await statusesOf(auctionId))]).toEqual(outcomes[0]?.status === 200 ? ['ACTIVE', 'DISMISSED'] : ['BLOCKED', 'ACTION_TAKEN']);
    });

    it('VE42 leaves no open report when a report and a block arrive together', async () => {
      const reporters = await Promise.all(Array.from({ length: 4 }, () => signedInAs(app, 'BUYER')));
      for (const reporter of reporters) {
        const auctionId = await createAuction(prisma, seller.id);
        const [created, blocked] = await Promise.all([
          report(auctionId, reporter),
          new Client(app).post(`/admin/auctions/${auctionId}/block`, { reason: NOTE }, accessCookie(admin.session)),
        ]);
        expect(blocked.status).toBe(200);
        expect([201, 404]).toContain(created.status);
        expect(await statusesOf(auctionId)).toEqual(created.status === 201 ? ['ACTION_TAKEN'] : []);
      }
    });

    it('VE42 keeps the report open when the auction cannot be blocked', async () => {
      const auctionId = await createAuction(prisma, seller.id);
      const reportId = await reported(auctionId);
      await prisma.auction.update({ where: { id: auctionId }, data: { status: 'CANCELLED' } });
      expect(outcomeOf(await resolve(reportId, 'BLOCK_AUCTION'))).toEqual({ status: 409, code: 'AUCTION_NOT_BLOCKABLE' });
      expect(await statusesOf(auctionId)).toEqual(['OPEN']);
      expect(await eventsOf(app, { userId: admin.id, type: 'ADMIN_ACTION' })).toEqual([]);
      expect((await resolve(reportId, 'DISMISS')).status).toBe(200);
    });

    it('VE42 rejects unknown reports, bad actions and missing notes', async () => {
      const reportId = await reported(await createAuction(prisma, seller.id));
      expect((await resolve(UNKNOWN_ID, 'DISMISS')).status).toBe(404);
      expect((await resolve(reportId, 'DELETE')).status).toBe(400);
      expect((await resolve(reportId, 'DISMISS', 'no')).status).toBe(400);
      expect((await resolve(reportId, 'DISMISS', null)).status).toBe(400);
    });

    it('V02 refuses the reporter and the seller', async () => {
      const reportId = await reported(await createAuction(prisma, seller.id));
      for (const { session } of [buyer, seller]) {
        expect((await resolve(reportId, 'DISMISS', NOTE, session)).status).toBe(403);
        expect((await new Client(app).get('/admin/reports', accessCookie(session))).status).toBe(403);
      }
    });
  });

  it('VE42 lists reports newest first and filters by status', async () => {
    const older = await reported(await createAuction(prisma, seller.id));
    const newer = await reported(await createAuction(prisma, seller.id));
    const list = async (query: string) => {
      const response = await new Client(app).get(`/admin/reports${query}`, accessCookie(admin.session));
      return (response.body as { items: { id: string }[] }).items.map(({ id }) => id).filter((id) => id === older || id === newer);
    };
    expect(await list('')).toEqual([newer, older]);
    await resolve(older, 'DISMISS');
    expect(await list('?status=OPEN')).toEqual([newer]);
    expect(await list('?status=DISMISSED')).toEqual([older]);
    expect((await new Client(app).get('/admin/reports?status=ANY', accessCookie(admin.session))).status).toBe(400);
  });
});
