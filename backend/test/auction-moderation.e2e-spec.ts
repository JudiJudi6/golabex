import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
import { AfterCommit } from '../src/common/after-commit.js';
import type { AuctionStatus } from '../src/generated/prisma/client.js';
import { PaymentExpiryService } from '../src/payments/payment-expiry.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RealtimeService } from '../src/realtime/realtime.service.js';
import { createAuction, createAuctionWithLeader, createWonAuction, HOUR_MS, MINUTE_MS } from './auction-helpers.js';
import { accessCookie, adminWithMfa, Client, eventsOf, MailCatcher, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, testConfig } from './create-app.js';
import { deliver, type FakeStripeGateway, fakeStripeOf, sessionIdOf, webhookPayload, withFakeStripe } from './stripe-helpers.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const REASON = 'Ring number does not match the photos';
const AMOUNT = 7_500;

type Account = { id: string; email: string; session: SessionCookies };

const codeOf = (response: Response) => (response.body as { error?: { code: string } }).error?.code;

describe('Auction moderation', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let stripe: FakeStripeGateway;
  let admin: Account;
  let seller: Account;
  let buyer: Account;
  let mail: MailCatcher;
  let broadcast: jest.SpyInstance;

  beforeAll(async () => {
    app = await createApp(testConfig(), [], withFakeStripe);
    prisma = app.get(PrismaService);
    stripe = fakeStripeOf(app);
  });

  beforeEach(async () => {
    stripe.reset();
    mail = new MailCatcher(app);
    broadcast = jest.spyOn(app.get(RealtimeService), 'auctionBlocked').mockReturnValue(undefined);
    [admin, seller, buyer] = await Promise.all([adminWithMfa(app), signedInAs(app, 'BREEDER'), signedInAs(app, 'BUYER')]);
  });

  afterEach(async () => {
    await settled();
    mail.fetchMock.mockRestore();
    broadcast.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  const settled = () => app.get(AfterCommit).drain();

  const block = (id: string, reason: unknown = REASON, session = admin.session) =>
    new Client(app).post(`/admin/auctions/${id}/block`, { reason }, accessCookie(session));

  const unblock = (id: string, session = admin.session) =>
    new Client(app).post(`/admin/auctions/${id}/unblock`, undefined, accessCookie(session));

  const detail = (id: string, viewer?: Account) => new Client(app).get(`/auctions/${id}`, viewer === undefined ? {} : accessCookie(viewer.session));

  const auctionOf = (id: string) => prisma.auction.findUniqueOrThrow({ where: { id } });

  const actionsOf = async (action: string) =>
    (await eventsOf(app, { userId: admin.id, type: 'ADMIN_ACTION' })).filter((event) => (event.details as { action: string }).action === action);

  const mailsTo = async (email: string) => (await mail.sent()).filter(({ to }) => to === email);

  const openSession = async (paymentId: string) => {
    const stripeSessionId = sessionIdOf(paymentId);
    await prisma.paymentCheckoutSession.create({
      data: { paymentId, attempt: 1, stripeSessionId, url: 'https://checkout.stripe.com/c/pay/x', expiresAt: new Date(Date.now() + HOUR_MS) },
    });
    return stripeSessionId;
  };

  const saleOf = async (auctionId: string) => {
    const { status, payment } = await prisma.auction.findUniqueOrThrow({
      where: { id: auctionId },
      include: { payment: { include: { checkoutSessions: true } } },
    });
    return { auction: status, payment: payment?.status, sessions: payment?.checkoutSessions.map((session) => session.status) };
  };

  const paid = (stripeSessionId: string, paymentId: string) =>
    deliver(
      app,
      webhookPayload('checkout.session.completed', {
        id: stripeSessionId,
        payment_status: 'paid',
        amount_total: AMOUNT,
        currency: 'pln',
        metadata: { paymentId },
        payment_intent: 'pi_test_1',
      }),
    );

  describe('block', () => {
    it('VE38 hides a running auction, stops bids, records the reason and tells viewers and the seller', async () => {
      const id = await createAuctionWithLeader(prisma, seller.id, buyer.id, AMOUNT);
      const response = await block(id);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id, status: 'BLOCKED', blockedReason: REASON });
      expect((await detail(id)).status).toBe(404);
      expect((await detail(id, buyer)).status).toBe(404);
      const bidder = await signedInAs(app, 'BUYER');
      const bid = await new Client(app).post(`/auctions/${id}/bids`, { amount: 9_000 }, accessCookie(bidder.session));
      expect(bid.status).toBe(404);
      expect(await prisma.auctionRevision.findMany({ where: { auctionId: id } })).toEqual([
        expect.objectContaining({ actorId: admin.id, changes: { blocked: { previousStatus: 'ACTIVE', reason: REASON } } }),
      ]);
      expect(await actionsOf('block_auction')).toEqual([
        expect.objectContaining({
          severity: 'WARN',
          details: { action: 'block_auction', auctionId: id, previousStatus: 'ACTIVE', reason: REASON, closedReports: 0 },
        }),
      ]);
      await settled();
      expect(broadcast.mock.calls).toEqual([[id]]);
      expect((await mailsTo(seller.email)).map(({ text }) => text)).toEqual([expect.stringContaining(REASON)]);
      expect(await mailsTo(buyer.email)).toEqual([]);
    });

    it('VE38 shows the reason to the owner and the admin only', async () => {
      const id = await createAuction(prisma, seller.id);
      expect((await detail(id, seller)).body).toMatchObject({ blockedReason: null });
      await block(id);
      expect((await detail(id, seller)).body).toMatchObject({ status: 'BLOCKED', blockedReason: REASON });
      expect((await detail(id, admin)).body).toMatchObject({ status: 'BLOCKED', blockedReason: REASON });
    });

    it('VE38 answers 200 without side effects when the auction is already blocked', async () => {
      const id = await createAuction(prisma, seller.id);
      await block(id);
      const again = await block(id, 'Another reason');
      expect(again.status).toBe(200);
      expect(again.body).toEqual({ id, status: 'BLOCKED', blockedReason: REASON });
      expect(await prisma.auctionRevision.count({ where: { auctionId: id } })).toBe(1);
      expect(await actionsOf('block_auction')).toHaveLength(1);
      expect(await mailsTo(seller.email)).toHaveLength(1);
    });

    it.each(['DRAFT', 'CANCELLED'] as const)('VE38 refuses to block a %s auction', async (status) => {
      const id = await createAuction(prisma, seller.id, { status });
      const response = await block(id);
      expect({ status: response.status, code: codeOf(response) }).toEqual({ status: 409, code: 'AUCTION_NOT_BLOCKABLE' });
      expect((await auctionOf(id)).status).toBe(status);
    });

    it.each(['PAID', 'UNPAID', 'ENDED_NO_BIDS'] as const)('VE38 hides a finished %s auction from the public', async (status) => {
      const id = await createAuction(prisma, seller.id, { status, endsAt: new Date(Date.now() - MINUTE_MS) });
      expect((await detail(id)).status).toBe(200);
      expect((await block(id)).status).toBe(200);
      expect((await detail(id)).status).toBe(404);
    });

    it.each(['four', 'x'.repeat(501), '    ', 'bad\u0000char', 5])('VE38 rejects the reason %j', async (reason) => {
      const id = await createAuction(prisma, seller.id);
      expect((await block(id, reason)).status).toBe(400);
      expect((await auctionOf(id)).status).toBe('ACTIVE');
    });

    it('VE38 answers 400 for a malformed id and 404 for an unknown one', async () => {
      expect((await block('not-a-uuid')).status).toBe(400);
      expect((await block(UNKNOWN_ID)).status).toBe(404);
      expect((await unblock(UNKNOWN_ID)).status).toBe(404);
    });

    it('V02 refuses moderation to the owner and to a buyer', async () => {
      const id = await createAuction(prisma, seller.id);
      for (const { session } of [seller, buyer]) {
        expect((await block(id, REASON, session)).status).toBe(403);
        expect((await unblock(id, session)).status).toBe(403);
      }
      expect((await auctionOf(id)).status).toBe('ACTIVE');
    });

    it('VE44 serialises a bid and a block that arrive together', async () => {
      const bidders = await Promise.all(Array.from({ length: 4 }, () => signedInAs(app, 'BUYER')));
      for (const bidder of bidders) {
        const id = await createAuction(prisma, seller.id);
        const [bid, blocked] = await Promise.all([
          new Client(app).post(`/auctions/${id}/bids`, { amount: 5_000 }, accessCookie(bidder.session)),
          block(id),
        ]);
        expect(blocked.status).toBe(200);
        expect([201, 404]).toContain(bid.status);
        const { status, bidCount } = await auctionOf(id);
        expect({ status, bidCount }).toEqual({ status: 'BLOCKED', bidCount: bid.status === 201 ? 1 : 0 });
        expect(await prisma.bid.count({ where: { auctionId: id } })).toBe(bidCount);
      }
    });
  });

  describe('unblock', () => {
    it('VE39 returns the auction to the catalog with the same end time', async () => {
      const id = await createAuctionWithLeader(prisma, seller.id, buyer.id, AMOUNT);
      const { endsAt } = await auctionOf(id);
      await block(id);
      const response = await unblock(id);
      expect(response.body).toEqual({ id, status: 'ACTIVE', blockedReason: null });
      expect((await detail(id)).status).toBe(200);
      expect(await auctionOf(id)).toMatchObject({ endsAt, bidCount: 1, highestBidderId: buyer.id });
      expect(await actionsOf('unblock_auction')).toEqual([expect.objectContaining({ details: { action: 'unblock_auction', auctionId: id } })]);
      expect((await unblock(id)).status).toBe(200);
      expect(await actionsOf('unblock_auction')).toHaveLength(1);
    });

    it('VE39 refuses to unblock after the end time', async () => {
      const id = await createAuction(prisma, seller.id, { status: 'BLOCKED', blockedReason: REASON, endsAt: new Date(Date.now() - 1_000) });
      const response = await unblock(id);
      expect({ status: response.status, code: codeOf(response) }).toEqual({ status: 409, code: 'UNBLOCK_AFTER_END' });
      expect((await auctionOf(id)).status).toBe('BLOCKED');
    });

    it('VE39 refuses to bring back an auction of a blocked seller', async () => {
      const id = await createAuction(prisma, seller.id);
      await new Client(app).post(`/admin/users/${seller.id}/block`, { reason: 'Fraud confirmed' }, accessCookie(admin.session));
      const response = await unblock(id);
      expect({ status: response.status, code: codeOf(response) }).toEqual({ status: 409, code: 'SELLER_NOT_ACTIVE' });
      expect((await auctionOf(id)).status).toBe('BLOCKED');
    });

    it.each<AuctionStatus>(['DRAFT', 'PAID', 'CANCELLED'])('VE39 leaves a %s auction as it is', async (status) => {
      const id = await createAuction(prisma, seller.id, { status });
      expect((await unblock(id)).body).toMatchObject({ status });
      expect(await actionsOf('unblock_auction')).toEqual([]);
    });
  });

  describe('auction that waits for payment', () => {
    it('VE40 closes the Stripe session, expires the payment and tells the winner not to pay', async () => {
      const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, AMOUNT);
      const sessionId = await openSession(paymentId);
      expect((await block(auctionId)).status).toBe(200);
      await settled();
      expect(stripe.expired).toEqual([sessionId]);
      expect(await saleOf(auctionId)).toEqual({ auction: 'BLOCKED', payment: 'EXPIRED', sessions: ['EXPIRED'] });
      const [toWinner, ...others] = await mailsTo(buyer.email);
      expect(others).toEqual([]);
      expect(toWinner?.text).toContain('Do not pay');
      expect(toWinner?.text).not.toContain(REASON);
      const won = await new Client(app).get('/account/won', accessCookie(buyer.session));
      expect(won.body).toMatchObject({ items: [{ auctionId, auctionBlocked: true, payment: { status: 'EXPIRED' } }] });
      const checkout = await new Client(app).post(`/auctions/${auctionId}/checkout`, undefined, accessCookie(buyer.session));
      expect(checkout.status).toBe(404);
    });

    it('VE40 blocks although Stripe is down and expires the payment in the next pass', async () => {
      const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, AMOUNT);
      await openSession(paymentId);
      stripe.expiry = 'unavailable';
      expect((await block(auctionId)).status).toBe(200);
      await settled();
      expect(await saleOf(auctionId)).toEqual({ auction: 'BLOCKED', payment: 'PENDING', sessions: ['OPEN'] });
      stripe.expiry = 'expired';
      await app.get(PaymentExpiryService).expireUnpaid();
      expect(await saleOf(auctionId)).toEqual({ auction: 'BLOCKED', payment: 'EXPIRED', sessions: ['EXPIRED'] });
    });

    it('VE40 ends with a refundable payment when the winner paid just before the block', async () => {
      const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, AMOUNT);
      const sessionId = await openSession(paymentId);
      stripe.expiry = 'complete';
      await block(auctionId);
      await settled();
      expect((await saleOf(auctionId)).payment).toBe('PENDING');
      expect((await paid(sessionId, paymentId)).status).toBe(200);
      expect(await saleOf(auctionId)).toEqual({ auction: 'BLOCKED', payment: 'EXPIRED', sessions: ['COMPLETE'] });
      expect(await eventsOf(app, { userId: buyer.id, type: 'PAID_AFTER_EXPIRY' })).toEqual([
        expect.objectContaining({ severity: 'HIGH', details: { reason: 'auction_blocked', stripeSessionId: sessionId, paymentId, auctionId } }),
      ]);
    });

    it('VE40 keeps a received payment when a paid auction is blocked', async () => {
      const { auctionId } = await createWonAuction(prisma, seller.id, buyer.id, AMOUNT, { status: 'PAID', paidAt: new Date() });
      await prisma.auction.update({ where: { id: auctionId }, data: { status: 'PAID' } });
      expect((await block(auctionId)).status).toBe(200);
      await settled();
      expect(await saleOf(auctionId)).toMatchObject({ auction: 'BLOCKED', payment: 'PAID' });
      expect(await mailsTo(buyer.email)).toEqual([]);
    });

    it('VE40 blocking the seller account cancels the unpaid sale and keeps the account reason private', async () => {
      const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, AMOUNT);
      await openSession(paymentId);
      const accountReason = 'Sold birds that do not exist';
      const response = await new Client(app).post(`/admin/users/${seller.id}/block`, { reason: accountReason }, accessCookie(admin.session));
      expect(response.status).toBe(200);
      await settled();
      expect(await saleOf(auctionId)).toEqual({ auction: 'BLOCKED', payment: 'EXPIRED', sessions: ['EXPIRED'] });
      expect((await mailsTo(buyer.email)).map(({ subject }) => subject)).toEqual(['An auction you won on GolabEx was removed']);
      expect(JSON.stringify(await mail.sent())).not.toContain(accountReason);
    });

    it('VE40 ends in one consistent state when a block and the webhook arrive together', async () => {
      const rounds = await Promise.all(
        Array.from({ length: 4 }, async () => {
          const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, AMOUNT);
          const sessionId = await openSession(paymentId);
          const [webhook, blocked] = await Promise.all([paid(sessionId, paymentId), block(auctionId)]);
          await settled();
          const late = await prisma.securityEvent.count({
            where: { type: 'PAID_AFTER_EXPIRY', details: { path: ['paymentId'], equals: paymentId } },
          });
          return { statuses: [webhook.status, blocked.status], sale: await saleOf(auctionId), late };
        }),
      );
      for (const { statuses, sale, late } of rounds) {
        expect(statuses).toEqual([200, 200]);
        expect([
          { auction: 'BLOCKED', payment: 'PAID', sessions: ['COMPLETE'] },
          { auction: 'BLOCKED', payment: 'EXPIRED', sessions: ['COMPLETE'] },
          { auction: 'BLOCKED', payment: 'EXPIRED', sessions: ['EXPIRED'] },
        ]).toContainEqual(sale);
        expect(late).toBe(sale.payment === 'PAID' ? 0 : 1);
      }
    });
  });
});
