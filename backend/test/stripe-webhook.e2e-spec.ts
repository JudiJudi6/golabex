import type { INestApplication } from '@nestjs/common';
import { AfterCommit } from '../src/common/after-commit.js';
import { StripeWebhookController } from '../src/payments/stripe-webhook.controller.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWonAuction, HOUR_MS } from './auction-helpers.js';
import { createUser, MailCatcher } from './auth-helpers.js';
import { createApp, errorOf, testConfig } from './create-app.js';
import { deliver, sessionIdOf, signatureOf, type WebhookSession, webhookPayload, withFakeStripe } from './stripe-helpers.js';

const AMOUNT = 7_500;

describe('Stripe webhook', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seller: { id: string; email: string };
  let buyer: { id: string; email: string };
  let mail: MailCatcher;

  beforeAll(async () => {
    app = await createApp(testConfig(), [], withFakeStripe);
    prisma = app.get(PrismaService);
    jest.spyOn(app.get(StripeWebhookController)['logger'], 'warn').mockReturnValue(undefined);
  });

  beforeEach(async () => {
    mail = new MailCatcher(app);
    seller = await createUser(app);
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
    const { id } = await prisma.paymentCheckoutSession.create({
      data: { paymentId, attempt, expiresAt: new Date(Date.now() + HOUR_MS) },
    });
    const stripeSessionId = sessionIdOf(id);
    await prisma.paymentCheckoutSession.update({
      where: { id },
      data: { stripeSessionId, url: `https://checkout.stripe.com/c/pay/${stripeSessionId}` },
    });
    return stripeSessionId;
  };

  const awaitingPayment = async () => {
    const won = await createWonAuction(prisma, seller.id, buyer.id, AMOUNT);
    return { ...won, sessionId: await openSession(won.paymentId) };
  };

  const paid = (sessionId: string, paymentId: string, overrides: Partial<WebhookSession> = {}): WebhookSession => ({
    id: sessionId,
    payment_status: 'paid',
    amount_total: AMOUNT,
    currency: 'pln',
    metadata: { paymentId },
    payment_intent: 'pi_test_1',
    ...overrides,
  });

  const completed = (sessionId: string, paymentId: string, overrides: Partial<WebhookSession> = {}) =>
    webhookPayload('checkout.session.completed', paid(sessionId, paymentId, overrides));

  const stateOf = async (paymentId: string) => {
    const { status, auction, checkoutSessions } = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { auction: true, checkoutSessions: { orderBy: { attempt: 'asc' } } },
    });
    return { payment: status, auction: auction.status, sessions: checkoutSessions.map((session) => session.status) };
  };

  const PENDING_STATE = { payment: 'PENDING', auction: 'AWAITING_PAYMENT', sessions: ['OPEN'] };
  const PAID_STATE = { payment: 'PAID', auction: 'PAID', sessions: ['COMPLETE'] };

  const paymentEvents = async (sessionId: string) => {
    const events = await prisma.securityEvent.findMany({ where: { details: { path: ['stripeSessionId'], equals: sessionId } } });
    return events.map(({ type, severity, userId, details }) => ({ type, severity, userId, details }));
  };

  it('V26 marks the payment as paid after a correctly signed event and tells both sides', async () => {
    const { paymentId, auctionId, sessionId } = await awaitingPayment();
    const response = await deliver(app, completed(sessionId, paymentId));
    expect(response.status).toBe(200);
    expect(await stateOf(paymentId)).toEqual(PAID_STATE);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { auctionId } });
    expect(payment.stripePaymentIntent).toBe('pi_test_1');
    expect(Math.abs((payment.paidAt?.getTime() ?? 0) - Date.now())).toBeLessThan(10_000);
    const sent = await mail.sent();
    expect(sent.map(({ to, subject }) => ({ to, subject }))).toEqual(
      expect.arrayContaining([
        { to: buyer.email, subject: 'Your GolabEx payment is confirmed' },
        { to: seller.email, subject: 'A GolabEx buyer paid for your pigeon' },
      ]),
    );
    expect(sent.find((message) => message.to === seller.email)?.text).not.toContain(buyer.email);
    expect(await paymentEvents(sessionId)).toEqual([]);
  });

  it.each([
    ['no signature', () => null],
    ['a malformed signature', () => 'garbage'],
    ['a signature made with another secret', (payload: string) => signatureOf(payload, `whsec_${'x'.repeat(24)}`)],
    ['a signature older than five minutes', (payload: string) => signatureOf(payload, undefined, Math.floor(Date.now() / 1000) - 301)],
    ['a signature of another body', (payload: string) => signatureOf(payload.replace(String(AMOUNT), '1'))],
  ])('V26 rejects an event with %s and changes nothing', async (_name, sign) => {
    const { paymentId, sessionId } = await awaitingPayment();
    const payload = completed(sessionId, paymentId);
    const before = await prisma.securityEvent.count({ where: { type: 'WEBHOOK_SIGNATURE_INVALID', severity: 'HIGH' } });
    const response = await deliver(app, payload, sign(payload));
    expect({ status: response.status, code: errorOf(response).code }).toEqual({ status: 400, code: 'WEBHOOK_SIGNATURE_INVALID' });
    expect(await stateOf(paymentId)).toEqual(PENDING_STATE);
    expect(await prisma.stripeEvent.count({ where: { id: (JSON.parse(payload) as { id: string }).id } })).toBe(0);
    expect(await prisma.securityEvent.count({ where: { type: 'WEBHOOK_SIGNATURE_INVALID', severity: 'HIGH' } })).toBe(before + 1);
  });

  it('V27 applies one event once, also when it arrives several times at the same moment', async () => {
    const { paymentId, sessionId } = await awaitingPayment();
    const payload = completed(sessionId, paymentId);
    const responses = await Promise.all(Array.from({ length: 5 }, () => deliver(app, payload)));
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    expect((await deliver(app, payload)).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual(PAID_STATE);
    expect(await paymentEvents(sessionId)).toEqual([]);
    expect((await mail.sent()).filter((message) => message.to === buyer.email)).toHaveLength(1);
  });

  it('V27 forgets an event whose transaction failed, so the repeated delivery still counts', async () => {
    const { paymentId, sessionId } = await awaitingPayment();
    const payload = completed(sessionId, paymentId);
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
        const response = await deliver(app, payload);
        expect({ status: response.status, code: errorOf(response).code }).toEqual({ status: 503, code: 'SERVICE_BUSY' });
      },
      { timeout: 10_000 },
    );
    expect((await deliver(app, payload)).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual(PAID_STATE);
  });

  it.each([
    ['a lower amount', { amount_total: 200 }, 'amount'],
    ['another currency', { currency: 'eur' }, 'amount'],
    ['another payment in the metadata', { metadata: { paymentId: '00000000-0000-4000-8000-000000000000' } }, 'payment_id'],
  ])('V28 refuses a signed event with %s and raises a HIGH event', async (_name, overrides, reason) => {
    const { paymentId, auctionId, sessionId } = await awaitingPayment();
    expect((await deliver(app, completed(sessionId, paymentId, overrides))).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual(PENDING_STATE);
    expect(await paymentEvents(sessionId)).toEqual([
      { type: 'PAYMENT_MISMATCH', severity: 'HIGH', userId: buyer.id, details: { reason, stripeSessionId: sessionId, paymentId, auctionId } },
    ]);
  });

  it('V28 refuses a session this application never stored', async () => {
    const { paymentId } = await awaitingPayment();
    const unknown = `cs_test_unknown_${paymentId}`;
    expect((await deliver(app, completed(unknown, paymentId))).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual(PENDING_STATE);
    expect(await paymentEvents(unknown)).toEqual([
      { type: 'PAYMENT_MISMATCH', severity: 'HIGH', userId: null, details: { reason: 'unknown_session', stripeSessionId: unknown } },
    ]);
  });

  it('VE07 keeps the payment pending when the session completed without a payment', async () => {
    const { paymentId, sessionId } = await awaitingPayment();
    expect((await deliver(app, completed(sessionId, paymentId, { payment_status: 'unpaid' }))).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual(PENDING_STATE);
    expect(await paymentEvents(sessionId)).toEqual([expect.objectContaining({ type: 'PAYMENT_NOT_PAID', severity: 'WARN' })]);
  });

  it.each([
    ['the payment expired', { payment: 'EXPIRED', auction: 'UNPAID' }],
    ['the auction was blocked', { payment: 'PENDING', auction: 'BLOCKED' }],
  ] as const)('VE06 changes nothing and raises PAID_AFTER_EXPIRY when %s', async (_name, closed) => {
    const { paymentId, auctionId, sessionId } = await awaitingPayment();
    await prisma.payment.update({ where: { id: paymentId }, data: { status: closed.payment } });
    await prisma.auction.update({ where: { id: auctionId }, data: { status: closed.auction } });
    expect((await deliver(app, completed(sessionId, paymentId))).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual({ ...closed, sessions: ['OPEN'] });
    expect(await paymentEvents(sessionId)).toEqual([expect.objectContaining({ type: 'PAID_AFTER_EXPIRY', severity: 'HIGH', userId: buyer.id })]);
    expect(await mail.sent()).toEqual([]);
  });

  it('VE08 accepts the payment made in an older session', async () => {
    const { paymentId, sessionId } = await awaitingPayment();
    await prisma.paymentCheckoutSession.update({ where: { stripeSessionId: sessionId }, data: { status: 'EXPIRED' } });
    await openSession(paymentId, 2);
    expect((await deliver(app, completed(sessionId, paymentId))).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual({ payment: 'PAID', auction: 'PAID', sessions: ['COMPLETE', 'OPEN'] });
  });

  it('VE08 expires only the session named in the event', async () => {
    const { paymentId, sessionId } = await awaitingPayment();
    await openSession(paymentId, 2);
    expect((await deliver(app, webhookPayload('checkout.session.expired', { id: sessionId }))).status).toBe(200);
    expect(await stateOf(paymentId)).toEqual({ ...PENDING_STATE, sessions: ['EXPIRED', 'OPEN'] });
  });

  it('VE08 does not reopen or expire a completed session', async () => {
    const { paymentId, sessionId } = await awaitingPayment();
    await deliver(app, completed(sessionId, paymentId));
    await deliver(app, webhookPayload('checkout.session.expired', { id: sessionId }));
    expect(await stateOf(paymentId)).toEqual(PAID_STATE);
  });

  it('VE36 raises a HIGH event when a second session pays for the same auction', async () => {
    const { paymentId, sessionId } = await awaitingPayment();
    const second = await openSession(paymentId, 2);
    await deliver(app, completed(sessionId, paymentId));
    expect((await deliver(app, completed(second, paymentId, { payment_intent: 'pi_test_2' }))).status).toBe(200);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).stripePaymentIntent).toBe('pi_test_1');
    expect(await paymentEvents(second)).toEqual([
      expect.objectContaining({ type: 'PAYMENT_MISMATCH', severity: 'HIGH', details: expect.objectContaining({ reason: 'already_paid' }) as object }),
    ]);
  });

  it('V26 acknowledges a signed event of another type without storing it', async () => {
    const payload = webhookPayload('payment_intent.created', { id: 'pi_test_other' });
    expect((await deliver(app, payload)).status).toBe(200);
    expect(await prisma.stripeEvent.count({ where: { type: 'payment_intent.created' } })).toBe(0);
  });
});
