import type { INestApplication } from '@nestjs/common';
import { AfterCommit } from '../src/common/after-commit.js';
import { PaymentExpiryService } from '../src/payments/payment-expiry.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWonAuction, HOUR_MS } from './auction-helpers.js';
import { accessCookie, adminWithMfa, Client, createUser, eventsOf, MailCatcher, type SessionCookies } from './auth-helpers.js';
import { createApp, testConfig } from './create-app.js';
import { deliver, type FakeStripeGateway, fakeStripeOf, sessionIdOf, webhookPayload, withFakeStripe } from './stripe-helpers.js';

const AMOUNT = 7_500;
const overdue = () => ({ dueAt: new Date(Date.now() - 1_000) });

describe('Payment expiry', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let expiry: PaymentExpiryService;
  let stripe: FakeStripeGateway;
  let admin: { session: SessionCookies };
  let sellerId: string;
  let buyer: { id: string };
  let mail: MailCatcher;

  beforeAll(async () => {
    app = await createApp(testConfig(), [], withFakeStripe);
    prisma = app.get(PrismaService);
    expiry = app.get(PaymentExpiryService);
    stripe = fakeStripeOf(app);
    admin = await adminWithMfa(app);
    sellerId = (await createUser(app)).id;
  });

  beforeEach(async () => {
    stripe.reset();
    mail = new MailCatcher(app);
    buyer = await createUser(app);
  });

  afterEach(async () => {
    await app.get(AfterCommit).drain();
    mail.fetchMock.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  const openSession = async (paymentId: string, attempt = 1) => {
    const stripeSessionId = sessionIdOf(`${paymentId}-${attempt}`);
    await prisma.paymentCheckoutSession.create({
      data: { paymentId, attempt, stripeSessionId, url: 'https://checkout.stripe.com/c/pay/x', expiresAt: new Date(Date.now() + HOUR_MS) },
    });
    return stripeSessionId;
  };

  const stateOf = async (paymentId: string) => {
    const { status, auction, checkoutSessions } = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { auction: true, checkoutSessions: { orderBy: { attempt: 'asc' } } },
    });
    return { payment: status, auction: auction.status, sessions: checkoutSessions.map((session) => session.status) };
  };

  const block = (userId: string) =>
    new Client(app).post(`/admin/users/${userId}/block`, { reason: 'Shill bidding confirmed' }, accessCookie(admin.session));

  const paidEvent = (sessionId: string, paymentId: string) =>
    webhookPayload('checkout.session.completed', {
      id: sessionId,
      payment_status: 'paid',
      amount_total: AMOUNT,
      currency: 'pln',
      metadata: { paymentId },
      payment_intent: 'pi_test_1',
    });

  it('VE23 expires an overdue payment after closing its session at Stripe', async () => {
    const { paymentId, auctionId } = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT, overdue());
    const sessionId = await openSession(paymentId);
    await expiry.expireUnpaid();
    expect(stripe.expired).toContain(sessionId);
    expect(await stateOf(paymentId)).toEqual({ payment: 'EXPIRED', auction: 'UNPAID', sessions: ['EXPIRED'] });
    expect(await eventsOf(app, { userId: buyer.id, type: 'PAYMENT_EXPIRED' })).toEqual([
      expect.objectContaining({ severity: 'WARN', details: { paymentId, auctionId, reason: 'overdue' } }),
    ]);
  });

  it('VE23 leaves a payment alone before its deadline', async () => {
    const { paymentId } = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT);
    await openSession(paymentId);
    await expiry.expireUnpaid();
    expect(await expiry.expire(paymentId)).toBe(false);
    expect((await stateOf(paymentId)).payment).toBe('PENDING');
  });

  it.each(['complete', 'unavailable'] as const)('VE23 keeps the payment pending when the session is %s', async (state) => {
    const { paymentId } = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT, overdue());
    await openSession(paymentId);
    stripe.expiry = state;
    await expiry.expireUnpaid();
    expect(await stateOf(paymentId)).toEqual({ payment: 'PENDING', auction: 'AWAITING_PAYMENT', sessions: ['OPEN'] });
    stripe.expiry = 'expired';
    expect(await expiry.expire(paymentId)).toBe(true);
  });

  it('VE23 waits for the next pass when a new session appeared during the Stripe call', async () => {
    const { paymentId } = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT, overdue());
    await openSession(paymentId);
    const calls = jest.spyOn(stripe, 'expireSession').mockImplementationOnce(async () => {
      await openSession(paymentId, 2);
      return 'expired';
    });
    expect(await expiry.expire(paymentId)).toBe(false);
    calls.mockRestore();
    expect((await stateOf(paymentId)).payment).toBe('PENDING');
    expect(await expiry.expire(paymentId)).toBe(true);
  });

  it('VE23 closes an attempt that has no session yet, so the running checkout cannot use it', async () => {
    const { paymentId } = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT, overdue());
    await prisma.paymentCheckoutSession.create({ data: { paymentId, attempt: 1, expiresAt: new Date(Date.now() + HOUR_MS) } });
    expect(await expiry.expire(paymentId)).toBe(true);
    expect((await stateOf(paymentId)).sessions).toEqual(['EXPIRED']);
  });

  it('VE23 ends in one consistent state when expiry, a block and the webhook run together', async () => {
    const rounds = await Promise.all(
      Array.from({ length: 4 }, async () => {
        const racer = await createUser(app);
        const { paymentId } = await createWonAuction(prisma, sellerId, racer.id, AMOUNT, overdue());
        const sessionId = await openSession(paymentId);
        const [webhook, blocked] = await Promise.all([
          deliver(app, paidEvent(sessionId, paymentId)),
          block(racer.id),
          expiry.expire(paymentId),
        ]);
        await app.get(AfterCommit).drain();
        const late = await prisma.securityEvent.count({ where: { type: 'PAID_AFTER_EXPIRY', userId: racer.id } });
        return { statuses: [webhook.status, blocked.status], state: await stateOf(paymentId), late };
      }),
    );
    for (const { statuses, state, late } of rounds) {
      expect(statuses).toEqual([200, 200]);
      expect([
        { state: { payment: 'PAID', auction: 'PAID', sessions: ['COMPLETE'] }, late: 0 },
        { state: { payment: 'EXPIRED', auction: 'UNPAID', sessions: ['EXPIRED'] }, late: 1 },
      ]).toContainEqual({ state, late });
    }
  });

  it('VE37 expires the payments of a blocked buyer right after the block', async () => {
    const { paymentId, auctionId } = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT);
    await openSession(paymentId);
    expect((await block(buyer.id)).status).toBe(200);
    await app.get(AfterCommit).drain();
    expect(await stateOf(paymentId)).toEqual({ payment: 'EXPIRED', auction: 'UNPAID', sessions: ['EXPIRED'] });
    expect(await eventsOf(app, { userId: buyer.id, type: 'PAYMENT_EXPIRED' })).toEqual([
      expect.objectContaining({ details: { paymentId, auctionId, reason: 'buyer_blocked' } }),
    ]);
  });

  it('VE37 blocks the buyer although Stripe is down and expires the payment in the next pass', async () => {
    const { paymentId } = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT);
    await openSession(paymentId);
    stripe.expiry = 'unavailable';
    expect((await block(buyer.id)).status).toBe(200);
    await app.get(AfterCommit).drain();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: buyer.id } })).status).toBe('BLOCKED');
    expect((await stateOf(paymentId)).payment).toBe('PENDING');
    stripe.expiry = 'expired';
    await expiry.expireUnpaid();
    expect(await stateOf(paymentId)).toEqual({ payment: 'EXPIRED', auction: 'UNPAID', sessions: ['EXPIRED'] });
  });

  it('VE37 expires the other payments when one of them fails', async () => {
    const first = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT, { dueAt: new Date(Date.now() - 2_000) });
    const second = await createWonAuction(prisma, sellerId, buyer.id, AMOUNT, overdue());
    await openSession(first.paymentId);
    const calls = jest.spyOn(stripe, 'expireSession').mockRejectedValue(new Error('unexpected'));
    const logged = jest.spyOn(expiry['logger'], 'error').mockReturnValue(undefined);
    await expiry.expireUnpaid();
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ paymentId: first.paymentId }), expect.any(String));
    calls.mockRestore();
    logged.mockRestore();
    expect((await stateOf(first.paymentId)).payment).toBe('PENDING');
    expect((await stateOf(second.paymentId)).payment).toBe('EXPIRED');
  });
});
