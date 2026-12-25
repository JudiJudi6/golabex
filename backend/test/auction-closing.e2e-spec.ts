import { setTimeout as delay } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { AfterCommit } from '../src/common/after-commit.js';
import { AuctionClosingService } from '../src/payments/auction-closing.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RealtimeService } from '../src/realtime/realtime.service.js';
import { createAuction, createAuctionWithLeader, HOUR_MS, MINUTE_MS } from './auction-helpers.js';
import { createUser, MailCatcher, signedInAs } from './auth-helpers.js';
import { createApp, testConfig } from './create-app.js';

const ended = () => ({ endsAt: new Date(Date.now() - 1_000) });

describe('Auction closing', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let closing: AuctionClosingService;
  let seller: { id: string; email: string };
  let mail: MailCatcher;
  let broadcast: jest.SpyInstance;

  beforeAll(async () => {
    app = await createApp(testConfig(), []);
    prisma = app.get(PrismaService);
    closing = app.get(AuctionClosingService);
    seller = await signedInAs(app, 'BREEDER');
  });

  beforeEach(() => {
    mail = new MailCatcher(app);
    broadcast = jest.spyOn(app.get(RealtimeService), 'auctionEnded');
  });

  afterEach(async () => {
    await app.get(AfterCommit).drain();
    mail.fetchMock.mockRestore();
    broadcast.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  const auctionRow = (id: string) => prisma.auction.findUniqueOrThrow({ where: { id }, include: { payment: true } });

  it('V25 closes an ended auction with bids: winner, amount from the database and 72 hours to pay', async () => {
    const winner = await createUser(app);
    const id = await createAuctionWithLeader(prisma, seller.id, winner.id, 7_500, ended());
    const before = Date.now();
    await closing.closeExpired();
    const auction = await auctionRow(id);
    expect(auction).toMatchObject({
      status: 'AWAITING_PAYMENT',
      winnerId: winner.id,
      payment: { buyerId: winner.id, amount: 7_500, currency: 'pln', status: 'PENDING', paidAt: null },
    });
    const dueInMs = (auction.payment?.dueAt.getTime() ?? 0) - before;
    expect(Math.abs(dueInMs - 72 * HOUR_MS)).toBeLessThan(10_000);
    await app.get(AfterCommit).drain();
    expect(broadcast).toHaveBeenCalledWith({ auctionId: id, status: 'ENDED', finalPrice: 7_500 });
  });

  it('V25 closes an ended auction without bids and creates no payment', async () => {
    const id = await createAuction(prisma, seller.id, ended());
    await closing.closeExpired();
    expect(await auctionRow(id)).toMatchObject({ status: 'ENDED_NO_BIDS', winnerId: null, payment: null });
    await app.get(AfterCommit).drain();
    expect(broadcast).toHaveBeenCalledWith({ auctionId: id, status: 'ENDED_NO_BIDS', finalPrice: null });
  });

  it('V25 closes once when several passes run at the same time and again later', async () => {
    const winner = await createUser(app);
    const id = await createAuctionWithLeader(prisma, seller.id, winner.id, 6_000, ended());
    const results = await Promise.all(Array.from({ length: 5 }, () => closing.close(id)));
    expect(results.filter(Boolean)).toHaveLength(1);
    const { payment } = await auctionRow(id);
    await closing.closeExpired();
    expect((await auctionRow(id)).payment).toEqual(payment);
    await app.get(AfterCommit).drain();
    expect(broadcast.mock.calls.filter(([event]) => (event as { auctionId: string }).auctionId === id)).toHaveLength(1);
  });

  it.each(['DRAFT', 'BLOCKED', 'CANCELLED'] as const)('V25 leaves a %s auction alone after its end', async (status) => {
    const id = await createAuction(prisma, seller.id, { status, ...ended() });
    await closing.closeExpired();
    expect((await auctionRow(id)).status).toBe(status);
  });

  it('V25 closes the remaining auctions when one of them fails', async () => {
    const winner = await createUser(app);
    const broken = await createAuctionWithLeader(prisma, seller.id, winner.id, 6_000, { endsAt: new Date(Date.now() - 2_000) });
    await prisma.payment.create({ data: { auctionId: broken, buyerId: winner.id, amount: 6_000, dueAt: new Date() } });
    const healthy = await createAuctionWithLeader(prisma, seller.id, winner.id, 6_000, ended());
    const logged = jest.spyOn(closing['logger'], 'error').mockReturnValue(undefined);
    await closing.closeExpired();
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ auctionId: broken }), expect.any(String));
    logged.mockRestore();
    expect((await auctionRow(broken)).status).toBe('ACTIVE');
    expect((await auctionRow(healthy)).status).toBe('AWAITING_PAYMENT');
    await prisma.auction.update({ where: { id: broken }, data: { status: 'BLOCKED' } });
  });

  it('VE02 leaves an auction active when an extending bid commits only after the original end', async () => {
    const winner = await createUser(app);
    const originalEnd = new Date(Date.now() + 500);
    const id = await createAuctionWithLeader(prisma, seller.id, winner.id, 5_000, { endsAt: originalEnd });
    await prisma.$transaction(async (tx) => {
      await tx.auction.update({ where: { id }, data: { endsAt: new Date(Date.now() + 2 * MINUTE_MS) } });
      await delay(originalEnd.getTime() - Date.now() + 200);
      expect(await prisma.auction.findUniqueOrThrow({ where: { id } })).toMatchObject({ endsAt: originalEnd });
      await closing.closeExpired();
    });
    expect(await closing.close(id)).toBe(false);
    expect(await auctionRow(id)).toMatchObject({ status: 'ACTIVE', winnerId: null, payment: null });
  });

  it('VE02 skips an auction locked by another transaction and closes it in the next pass', async () => {
    const id = await createAuction(prisma, seller.id, ended());
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM auctions WHERE id = ${id}::uuid FOR UPDATE`;
      expect(await closing.close(id)).toBe(false);
    });
    expect(await closing.close(id)).toBe(true);
  });

  describe('e-mails', () => {
    const mailsTo = async (email: string) => (await mail.sent()).filter((message) => message.to === email);

    it('VE14 tells the winner what to pay and by when, and the seller that the sale waits for payment', async () => {
      const winner = await createUser(app);
      const id = await createAuctionWithLeader(prisma, seller.id, winner.id, 7_550, { title: 'Blue hen', ...ended() });
      await closing.close(id);
      const dueAt = (await auctionRow(id)).payment?.dueAt.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
      const [won] = await mailsTo(winner.email);
      expect(won?.subject).toBe('You won an auction on GolabEx');
      expect(won?.text).toContain(`You won "Blue hen" for 75.50 PLN. Pay by ${dueAt} UTC`);
      expect(won?.text).toContain('http://localhost:8080/account/won');
      const [sold] = await mailsTo(seller.email);
      expect(sold?.text).toContain('"Blue hen" ended at 75.50 PLN');
      expect(sold?.text).not.toContain(winner.email);
    });

    it('VE14 tells the seller that nobody bid', async () => {
      const id = await createAuction(prisma, seller.id, ended());
      await closing.close(id);
      expect((await mailsTo(seller.email)).map((message) => message.subject)).toEqual(['Your GolabEx auction ended without bids']);
    });

    it('VE14 closes the auction of a blocked leader without writing to that person', async () => {
      const winner = await createUser(app, 'BLOCKED');
      const id = await createAuctionWithLeader(prisma, seller.id, winner.id, 7_500, ended());
      await closing.close(id);
      expect(await mailsTo(winner.email)).toEqual([]);
      expect((await auctionRow(id)).status).toBe('AWAITING_PAYMENT');
    });
  });
});
