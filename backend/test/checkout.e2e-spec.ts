import type { INestApplication } from '@nestjs/common';
import { ApiError } from '../src/common/errors/api-error.js';
import { PaymentExpiryService } from '../src/payments/payment-expiry.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAuction, createWonAuction, MINUTE_MS } from './auction-helpers.js';
import { accessCookie, adminWithMfa, Client, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, errorOf, testConfig } from './create-app.js';
import { type FakeStripeGateway, fakeStripeOf, sessionIdOf, withFakeStripe } from './stripe-helpers.js';

type SignedIn = { id: string; email: string; session: SessionCookies };

describe('Checkout', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let stripe: FakeStripeGateway;
  let seller: SignedIn;
  let buyer: SignedIn;

  beforeAll(async () => {
    app = await createApp(testConfig(), [], withFakeStripe);
    prisma = app.get(PrismaService);
    stripe = fakeStripeOf(app);
    seller = await signedInAs(app, 'BREEDER');
    buyer = await signedInAs(app, 'BUYER');
  });

  beforeEach(() => {
    stripe.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  const checkout = (auctionId: string, user: SignedIn = buyer) =>
    new Client(app).post(`/auctions/${auctionId}/checkout`, undefined, accessCookie(user.session));

  const attemptsOf = (paymentId: string) => prisma.paymentCheckoutSession.findMany({ where: { paymentId }, orderBy: { attempt: 'asc' } });

  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * MINUTE_MS);

  const urlOf = (attemptId: string) => `https://checkout.stripe.com/c/pay/${sessionIdOf(attemptId)}`;

  it('V28 VE08 opens a 35-minute session for the amount stored in the database', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    const response = await new Client(app).post(`/auctions/${auctionId}/checkout`, { amount: 200 }, accessCookie(buyer.session));
    expect(response.status).toBe(200);
    const [attempt, ...others] = await attemptsOf(paymentId);
    expect(others).toEqual([]);
    expect(response.body).toEqual({ url: urlOf(attempt?.id ?? '') });
    expect(attempt).toMatchObject({ attempt: 1, status: 'OPEN', stripeSessionId: sessionIdOf(attempt?.id ?? ''), url: urlOf(attempt?.id ?? '') });
    expect(stripe.created).toEqual([
      expect.objectContaining({ attemptId: attempt?.id, paymentId, auctionId, amount: 7_500, expiresAt: attempt?.expiresAt }),
    ]);
    const lifetime = (attempt?.expiresAt.getTime() ?? 0) - Date.now();
    expect(Math.abs(lifetime - 35 * MINUTE_MS)).toBeLessThan(10_000);
  });

  it('V03 answers 404 to the seller and to another buyer, and never calls Stripe', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    const stranger = await signedInAs(app, 'BUYER');
    for (const user of [seller, stranger]) {
      const response = await checkout(auctionId, user);
      expect({ status: response.status, code: errorOf(response).code }).toEqual({ status: 404, code: 'NOT_FOUND' });
    }
    expect(await attemptsOf(paymentId)).toEqual([]);
    expect(stripe.created).toEqual([]);
  });

  it('V03 refuses an administrator', async () => {
    const { auctionId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    expect((await checkout(auctionId, await adminWithMfa(app))).status).toBe(403);
  });

  it('V03 answers 404 when the auction has no payment or is blocked', async () => {
    const active = await createAuction(prisma, seller.id);
    const { auctionId: blocked } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    await prisma.auction.update({ where: { id: blocked }, data: { status: 'BLOCKED' } });
    for (const id of [active, blocked]) {
      expect((await checkout(id)).status).toBe(404);
    }
  });

  it.each([
    ['PAID', 'PAID'],
    ['EXPIRED', 'UNPAID'],
  ] as const)('VE06 refuses a checkout for a payment that is %s', async (status, auctionStatus) => {
    const { auctionId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500, { status });
    await prisma.auction.update({ where: { id: auctionId }, data: { status: auctionStatus } });
    const response = await checkout(auctionId);
    expect({ status: response.status, code: errorOf(response).code }).toEqual({ status: 409, code: 'PAYMENT_NOT_PENDING' });
    expect(stripe.created).toEqual([]);
  });

  it('VE06 refuses a new session 34 minutes before the deadline and names the deadline', async () => {
    const dueAt = inMinutes(34);
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500, { dueAt });
    const response = await checkout(auctionId);
    expect(response.status).toBe(409);
    expect(errorOf(response)).toMatchObject({ code: 'PAYMENT_WINDOW_CLOSING', details: { dueAt: dueAt.toISOString() } });
    expect(await attemptsOf(paymentId)).toEqual([]);
  });

  it('VE08 returns the open session again, also close to the deadline, without calling Stripe', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    const first = await checkout(auctionId);
    await prisma.payment.update({ where: { id: paymentId }, data: { dueAt: inMinutes(34) } });
    expect((await checkout(auctionId)).body).toEqual(first.body);
    expect(stripe.created).toHaveLength(1);
  });

  it('VE08 gives parallel checkouts one attempt and one address', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    const responses = await Promise.all(Array.from({ length: 5 }, () => checkout(auctionId)));
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    const attempts = await attemptsOf(paymentId);
    expect(attempts).toHaveLength(1);
    expect(new Set(responses.map((response) => (response.body as { url: string }).url))).toEqual(new Set([urlOf(attempts[0]?.id ?? '')]));
  });

  it('VE09 answers 503 when Stripe is unavailable and repeats the same attempt with the same parameters', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    stripe.beforeCreate = () => Promise.reject(new ApiError('PAYMENT_PROVIDER_UNAVAILABLE'));
    const failed = await checkout(auctionId);
    expect({ status: failed.status, code: errorOf(failed).code }).toEqual({ status: 503, code: 'PAYMENT_PROVIDER_UNAVAILABLE' });
    stripe.beforeCreate = () => Promise.resolve();
    expect((await checkout(auctionId)).status).toBe(200);
    expect(await attemptsOf(paymentId)).toHaveLength(1);
    expect(stripe.created).toHaveLength(2);
    expect(stripe.created[1]).toEqual(stripe.created[0]);
  });

  it.each([
    ['has no session and less than 31 minutes left', { expiresAt: inMinutes(30.5) }],
    ['has a session that is about to end', { expiresAt: inMinutes(0.5), stripeSessionId: 'cs_test_old', url: 'https://checkout.stripe.com/c/pay/cs_test_old' }],
  ])('VE09 starts the next attempt when the previous one %s', async (_name, previous) => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    await prisma.paymentCheckoutSession.create({ data: { paymentId, attempt: 1, ...previous } });
    expect((await checkout(auctionId)).status).toBe(200);
    expect(await attemptsOf(paymentId)).toEqual([
      expect.objectContaining({ attempt: 1, status: 'EXPIRED' }),
      expect.objectContaining({ attempt: 2, status: 'OPEN' }),
    ]);
    expect(stripe.expired).toEqual('stripeSessionId' in previous ? [previous.stripeSessionId] : []);
  });

  it.each([
    ['is already paid', 'complete', 409, 'PAYMENT_PROCESSING'],
    ['cannot be checked', 'unavailable', 503, 'PAYMENT_PROVIDER_UNAVAILABLE'],
  ] as const)('VE09 opens no second session when the previous one %s', async (_name, state, status, code) => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    await prisma.paymentCheckoutSession.create({
      data: { paymentId, attempt: 1, expiresAt: inMinutes(-1), stripeSessionId: `cs_test_${paymentId}`, url: 'https://checkout.stripe.com/c/pay/old' },
    });
    stripe.expiry = state;
    const response = await checkout(auctionId);
    expect({ status: response.status, code: errorOf(response).code }).toEqual({ status, code });
    expect(stripe.expired).toEqual([`cs_test_${paymentId}`]);
    expect(stripe.created).toEqual([]);
    expect(await attemptsOf(paymentId)).toEqual([expect.objectContaining({ attempt: 1, status: 'OPEN' })]);
    await prisma.payment.update({ where: { id: paymentId }, data: { dueAt: inMinutes(-1) } });
    expect(await app.get(PaymentExpiryService).expire(paymentId)).toBe(false);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING');
  });

  it('VE09 opens one next session when two checkouts close the previous one at once', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    await prisma.paymentCheckoutSession.create({
      data: { paymentId, attempt: 1, expiresAt: inMinutes(0.5), stripeSessionId: `cs_test_${paymentId}`, url: 'https://checkout.stripe.com/c/pay/old' },
    });
    const responses = await Promise.all([checkout(auctionId), checkout(auctionId)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(responses[0]?.body).toEqual(responses[1]?.body);
    expect(new Set(stripe.expired)).toEqual(new Set([`cs_test_${paymentId}`]));
    expect((await attemptsOf(paymentId)).map(({ attempt, status }) => [attempt, status])).toEqual([
      [1, 'EXPIRED'],
      [2, 'OPEN'],
    ]);
  });

  it('VE09 opens no next session when the previous one gets its address during the checkout', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    const { id } = await prisma.paymentCheckoutSession.create({ data: { paymentId, attempt: 1, expiresAt: inMinutes(30.5) } });
    const saved = { stripeSessionId: sessionIdOf(id), url: urlOf(id) };
    const response = await prisma.$transaction(async (tx) => {
      await tx.paymentCheckoutSession.update({ where: { id }, data: saved });
      const pending = checkout(auctionId).then((result) => result);
      await new Promise((resolve) => setTimeout(resolve, 700));
      return { pending };
    });
    const refused = await response.pending;
    expect({ status: refused.status, code: errorOf(refused).code }).toEqual({ status: 503, code: 'SERVICE_BUSY' });
    expect(await attemptsOf(paymentId)).toEqual([expect.objectContaining({ attempt: 1, status: 'OPEN', ...saved })]);
    expect((await checkout(auctionId)).body).toEqual({ url: saved.url });
    expect(stripe.created).toEqual([]);
  });

  it('VE35 expires the fresh session and hides its address when the payment expired during the Stripe call', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    stripe.beforeCreate = async () => {
      await prisma.paymentCheckoutSession.updateMany({ where: { paymentId }, data: { status: 'EXPIRED' } });
      await prisma.payment.update({ where: { id: paymentId }, data: { status: 'EXPIRED' } });
    };
    const response = await checkout(auctionId);
    expect({ status: response.status, code: errorOf(response).code }).toEqual({ status: 409, code: 'PAYMENT_NOT_PENDING' });
    expect(response.text).not.toContain('checkout.stripe.com');
    const [attempt] = await attemptsOf(paymentId);
    expect(attempt).toMatchObject({ status: 'EXPIRED', stripeSessionId: null, url: null });
    expect(stripe.expired).toEqual([sessionIdOf(attempt?.id ?? '')]);
  });

  it('V03 refuses a buyer blocked after signing in', async () => {
    const blocked = await signedInAs(app, 'BUYER');
    const { auctionId } = await createWonAuction(prisma, seller.id, blocked.id, 7_500);
    await prisma.user.update({ where: { id: blocked.id }, data: { status: 'BLOCKED' } });
    expect((await checkout(auctionId, blocked)).status).toBe(401);
    expect(stripe.created).toEqual([]);
  });
});
