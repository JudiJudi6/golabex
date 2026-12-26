import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAuction, createWonAuction, HOUR_MS } from './auction-helpers.js';
import { accessCookie, adminWithMfa, Client, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, errorOf, testConfig } from './create-app.js';

type SignedIn = { id: string; session: SessionCookies };
type List = { items: Record<string, unknown>[]; page: number; pageSize: number; total: number };

describe('Won auctions and payment state', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seller: SignedIn;
  let buyer: SignedIn;
  let stranger: SignedIn;

  beforeAll(async () => {
    app = await createApp(testConfig(), []);
    prisma = app.get(PrismaService);
    [seller, buyer, stranger] = await Promise.all([signedInAs(app, 'BREEDER'), signedInAs(app, 'BUYER'), signedInAs(app, 'BUYER')]);
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string, user?: SignedIn) => new Client(app).get(path, user === undefined ? {} : accessCookie(user.session));

  it('V03 lists only the won auctions of the signed-in user, newest first, and filters by payment status', async () => {
    const dueAt = new Date(Date.now() + 10 * HOUR_MS);
    const paidAt = new Date();
    const paid = await createWonAuction(prisma, seller.id, buyer.id, 5_000, { status: 'PAID', dueAt, paidAt, createdAt: new Date(Date.now() - HOUR_MS) });
    const pending = await createWonAuction(prisma, seller.id, buyer.id, 7_500, { dueAt });
    await createWonAuction(prisma, seller.id, stranger.id, 9_000);
    const pendingItem = {
      auctionId: pending.auctionId,
      title: 'Racing homer',
      finalPrice: 7_500,
      auctionBlocked: false,
      payment: { id: pending.paymentId, status: 'PENDING', dueAt: dueAt.toISOString(), paidAt: null },
    };
    const paidItem = {
      auctionId: paid.auctionId,
      title: 'Racing homer',
      finalPrice: 5_000,
      auctionBlocked: false,
      payment: { id: paid.paymentId, status: 'PAID', dueAt: dueAt.toISOString(), paidAt: paidAt.toISOString() },
    };
    const all = await get('/account/won', buyer);
    expect(all.status).toBe(200);
    expect(all.body as List).toEqual({ items: [pendingItem, paidItem], page: 1, pageSize: 20, total: 2 });
    expect((await get('/account/won?status=PENDING', buyer)).body as List).toMatchObject({ items: [pendingItem], total: 1 });
    expect((await get('/account/won?status=EXPIRED', buyer)).body as List).toMatchObject({ items: [], total: 0 });
  });

  it('V03 refuses a guest, an administrator and an unknown status', async () => {
    const admin = await adminWithMfa(app);
    expect((await get('/account/won')).status).toBe(401);
    expect((await get('/account/won', admin)).status).toBe(403);
    const invalid = await get('/account/won?status=REFUNDED', buyer);
    expect({ status: invalid.status, code: errorOf(invalid).code }).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
  });

  it('VX08 shows myPayment to the winner and to nobody else', async () => {
    const { auctionId, paymentId } = await createWonAuction(prisma, seller.id, buyer.id, 7_500);
    const admin = await adminWithMfa(app);
    const winnerView = (await get(`/auctions/${auctionId}`, buyer)).body as { status: string; myPayment: unknown };
    expect(winnerView).toMatchObject({ status: 'AWAITING_PAYMENT', myPayment: { id: paymentId, status: 'PENDING', amount: 7_500 } });
    for (const viewer of [undefined, stranger, seller, admin]) {
      const response = await get(`/auctions/${auctionId}`, viewer);
      expect((response.body as { myPayment: unknown }).myPayment).toBeNull();
      expect(response.text).not.toContain(paymentId);
    }
  });

  it('VX08 shows the seller the payment state without the buyer or the payment number', async () => {
    const breeder = await signedInAs(app, 'BREEDER');
    const { auctionId, paymentId } = await createWonAuction(prisma, breeder.id, buyer.id, 7_500);
    const unsold = await createAuction(prisma, breeder.id);
    const response = await get('/account/auctions', breeder);
    const payments = new Map((response.body as List).items.map((item) => [item['id'], item['payment']]));
    expect(payments.get(auctionId)).toEqual({ status: 'PENDING', dueAt: expect.any(String) as string, paidAt: null });
    expect(payments.get(unsold)).toBeNull();
    expect(response.text).not.toContain(paymentId);
    expect(response.text).not.toContain(buyer.id);
  });
});
