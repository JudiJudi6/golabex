import { randomBytes, randomInt } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
import { blockSellerAuctions } from '../src/auctions/block-auctions.js';
import { StorageService } from '../src/auctions/storage.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { accessCookie, adminWithMfa, Client, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, errorOf, testConfig } from './create-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const SIGNED_PREFIX = 'https://storage.example.test/signed/';
const ACCOUNT_REASON = 'Sold birds that were never shipped to buyers';

type Summary = { id: string; title: string; status: string; coverPhotoUrl: string | null };
type OwnItem = Summary & { payment: null };
type AdminItem = Summary & { ringNumber: string; createdAt: string; blockedReason: string | null; seller: { id: string; displayName: string } };
type Revision = { id: string; actor: { id: string; displayName: string; role: string }; changes: Record<string, unknown>; createdAt: string };
type PageOf<T> = { items: T[]; page: number; pageSize: number; total: number };

const pageOf = <T>(response: Response) => response.body as PageOf<T>;

function uniqueRing(): string {
  return `PL-${String(randomInt(10_000)).padStart(4, '0')}-24-${randomInt(1_000_000)}`;
}

function uniqueToken(): string {
  return [...randomBytes(10)].map((byte) => String.fromCharCode(97 + (byte % 26))).join('');
}

describe('Auction lists for owners and admins', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeEach(async () => {
    const storage = {
      signedUrls: (keys: string[]) => Promise.resolve(new Map(keys.map((key) => [key, `${SIGNED_PREFIX}${key}`]))),
      upload: () => Promise.resolve(),
      remove: () => Promise.resolve(true),
    };
    app = await createApp(testConfig(), [], (builder) => builder.overrideProvider(StorageService).useValue(storage));
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await app.close();
  });

  const client = () => new Client(app);

  async function draftOf(session: SessionCookies, title = `Racing homer ${uniqueToken()}`): Promise<string> {
    const response = await client().post(
      '/auctions',
      {
        ringNumber: uniqueRing(),
        breed: 'RACING_HOMER',
        sex: 'MALE',
        hatchYear: 2024,
        title,
        description: 'Healthy and vaccinated.',
        startingPrice: 5_000,
        durationHours: 72,
      },
      accessCookie(session),
    );
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  async function activeOf(session: SessionCookies, title?: string): Promise<string> {
    const id = await draftOf(session, title);
    expect((await client().post(`/auctions/${id}/publish`, undefined, accessCookie(session))).status).toBe(200);
    return id;
  }

  async function withCover(auctionId: string): Promise<string> {
    const storageKey = `${auctionId}/${randomBytes(8).toString('hex')}.webp`;
    await prisma.auctionPhoto.create({ data: { auctionId, storageKey, position: 1 } });
    return storageKey;
  }

  const statusOf = async (id: string) =>
    prisma.auction.findUniqueOrThrow({ where: { id }, select: { status: true, blockedReason: true } });

  describe('GET /account/auctions', () => {
    it('V03 lists only the breeder own auctions, drafts included, newest first, with payment null', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const other = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      const active = await activeOf(breeder.session);
      const key = await withCover(active);
      await activeOf(other.session);
      const response = await client().get('/account/auctions', accessCookie(breeder.session));
      expect(response.status).toBe(200);
      const page = pageOf<OwnItem>(response);
      expect(page).toMatchObject({ page: 1, pageSize: 20, total: 2 });
      expect(page.items.map((item) => item.id)).toEqual([active, draft]);
      expect(page.items[0]).toMatchObject({ status: 'ACTIVE', payment: null, coverPhotoUrl: `${SIGNED_PREFIX}${key}` });
      expect(page.items[1]).toMatchObject({ status: 'DRAFT', payment: null, coverPhotoUrl: null });
    });

    it('V03 filters by status and rejects an unknown status or page', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      await activeOf(breeder.session);
      const drafts = await client().get('/account/auctions?status=DRAFT', accessCookie(breeder.session));
      expect(pageOf<OwnItem>(drafts).items.map((item) => item.id)).toEqual([draft]);
      for (const query of ['status=OPEN', 'page=0', 'sellerId=x']) {
        const response = await client().get(`/account/auctions?${query}`, accessCookie(breeder.session));
        expect(response.status).toBe(400);
        expect(errorOf(response).code).toBe('VALIDATION_FAILED');
      }
    });

    it('VX16 refuses a buyer with 403 and a guest with 401', async () => {
      const buyer = await signedInAs(app, 'BUYER');
      expect((await client().get('/account/auctions', accessCookie(buyer.session))).status).toBe(403);
      expect((await client().get('/account/auctions')).status).toBe(401);
    });
  });

  describe('GET /admin/auctions', () => {
    it('VX07 shows an admin every status with seller and ring, signing covers only for auctions the admin may view', async () => {
      const admin = await adminWithMfa(app);
      const breeder = await signedInAs(app, 'BREEDER');
      const token = uniqueToken();
      const draft = await draftOf(breeder.session, `Draft ${token}`);
      const active = await activeOf(breeder.session, `Active ${token}`);
      const draftKey = await withCover(draft);
      const activeKey = await withCover(active);
      const response = await client().get(`/admin/auctions?q=${token}`, accessCookie(admin.session));
      expect(response.status).toBe(200);
      const items = pageOf<AdminItem>(response).items;
      expect(items.map((item) => item.id)).toEqual([active, draft]);
      expect(items[0]).toMatchObject({ status: 'ACTIVE', seller: { id: breeder.id, displayName: 'Test Breeder' }, coverPhotoUrl: `${SIGNED_PREFIX}${activeKey}` });
      expect(items[0]?.ringNumber).toMatch(/^PL-/);
      expect(items[1]).toMatchObject({ status: 'DRAFT', blockedReason: null, coverPhotoUrl: null });
      expect(JSON.stringify(response.body)).not.toContain(draftKey);
      expect(JSON.stringify(response.body)).not.toContain(breeder.email);
    });

    it('V33 filters by status and treats % in q as a literal', async () => {
      const admin = await adminWithMfa(app);
      const breeder = await signedInAs(app, 'BREEDER');
      const token = uniqueToken();
      const draft = await draftOf(breeder.session, `Draft ${token}`);
      await activeOf(breeder.session, `Active ${token}`);
      const drafts = await client().get(`/admin/auctions?status=DRAFT&q=${token}`, accessCookie(admin.session));
      expect(pageOf<AdminItem>(drafts).items.map((item) => item.id)).toEqual([draft]);
      const literal = await client().get(`/admin/auctions?q=${encodeURIComponent(`${token}%`)}`, accessCookie(admin.session));
      expect(pageOf<AdminItem>(literal).total).toBe(0);
    });

    it('VX16 closes the list to breeders with FORBIDDEN and to admins without MFA with MFA_REQUIRED', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const admin = await signedInAs(app, 'ADMIN');
      const asBreeder = await client().get('/admin/auctions', accessCookie(breeder.session));
      expect([asBreeder.status, errorOf(asBreeder).code]).toEqual([403, 'FORBIDDEN']);
      const asAdmin = await client().get('/admin/auctions', accessCookie(admin.session));
      expect([asAdmin.status, errorOf(asAdmin).code]).toEqual([403, 'MFA_REQUIRED']);
    });
  });

  describe('GET /admin/auctions/:id/revisions', () => {
    it('VX07 lists the field history newest first with the actor', async () => {
      const admin = await adminWithMfa(app);
      const breeder = await signedInAs(app, 'BREEDER');
      const id = await activeOf(breeder.session);
      expect((await client().patch(`/auctions/${id}`, { title: 'Renamed racing homer' }, accessCookie(breeder.session))).status).toBe(200);
      const response = await client().get(`/admin/auctions/${id}/revisions`, accessCookie(admin.session));
      expect(response.status).toBe(200);
      const page = pageOf<Revision>(response);
      expect(page.total).toBe(3);
      expect(page.items.map((item) => Object.keys(item.changes)[0])).toEqual(['updated', 'published', 'created']);
      expect(page.items[0]).toMatchObject({
        actor: { id: breeder.id, displayName: 'Test Breeder', role: 'BREEDER' },
        changes: { updated: { title: { to: 'Renamed racing homer' } } },
      });
    });

    it('VX07 answers 404 for an unknown auction, 400 for a malformed id and 403 without MFA', async () => {
      const admin = await adminWithMfa(app);
      const unknown = await client().get(`/admin/auctions/${UNKNOWN_ID}/revisions`, accessCookie(admin.session));
      expect([unknown.status, errorOf(unknown).code]).toEqual([404, 'NOT_FOUND']);
      const malformed = await client().get('/admin/auctions/1%20OR%201=1/revisions', accessCookie(admin.session));
      expect(malformed.status).toBe(400);
      const withoutMfa = await signedInAs(app, 'ADMIN');
      const denied = await client().get(`/admin/auctions/${UNKNOWN_ID}/revisions`, accessCookie(withoutMfa.session));
      expect([denied.status, errorOf(denied).code]).toEqual([403, 'MFA_REQUIRED']);
    });
  });

  describe('blocking a seller', () => {
    it('VE32 blocks the seller active auctions in the same transaction, leaves drafts and closed ones, and keeps the account reason private', async () => {
      const admin = await adminWithMfa(app);
      const breeder = await signedInAs(app, 'BREEDER');
      const bystander = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      const active = [await activeOf(breeder.session), await activeOf(breeder.session)];
      const cancelled = await activeOf(breeder.session);
      expect((await client().post(`/auctions/${cancelled}/cancel`, undefined, accessCookie(breeder.session))).status).toBe(200);
      const untouched = await activeOf(bystander.session);
      const response = await client().post(`/admin/users/${breeder.id}/block`, { reason: ACCOUNT_REASON }, accessCookie(admin.session));
      expect(response.status).toBe(200);
      for (const id of active) {
        expect(await statusOf(id)).toEqual({ status: 'BLOCKED', blockedReason: 'Seller account blocked' });
        const revision = await prisma.auctionRevision.findFirstOrThrow({ where: { auctionId: id }, orderBy: { createdAt: 'desc' } });
        expect(revision).toMatchObject({ actorId: admin.id, changes: { blocked: { previousStatus: 'ACTIVE', reason: 'Seller account blocked' } } });
        expect((await client().get(`/auctions/${id}`)).status).toBe(404);
      }
      expect((await statusOf(draft)).status).toBe('DRAFT');
      expect((await statusOf(cancelled)).status).toBe('CANCELLED');
      expect((await statusOf(untouched)).status).toBe('ACTIVE');
      const event = await prisma.securityEvent.findFirstOrThrow({ where: { userId: admin.id, type: 'ADMIN_ACTION' } });
      expect(event.details).toMatchObject({ action: 'block_user', targetUserId: breeder.id, blockedAuctions: 2 });
      const revisions = await prisma.auctionRevision.findMany({ where: { auctionId: { in: active } } });
      expect(JSON.stringify(revisions)).not.toContain(ACCOUNT_REASON);
      const listed = await client().get(`/admin/auctions?status=BLOCKED`, accessCookie(admin.session));
      expect(JSON.stringify(listed.body)).not.toContain(ACCOUNT_REASON);
    });

    it('VE32 leaves auctions blocked after the account is unblocked and does not block twice', async () => {
      const admin = await adminWithMfa(app);
      const breeder = await signedInAs(app, 'BREEDER');
      const active = await activeOf(breeder.session);
      expect((await client().post(`/admin/users/${breeder.id}/block`, { reason: ACCOUNT_REASON }, accessCookie(admin.session))).status).toBe(200);
      expect((await client().post(`/admin/users/${breeder.id}/block`, { reason: ACCOUNT_REASON }, accessCookie(admin.session))).status).toBe(200);
      expect((await client().post(`/admin/users/${breeder.id}/unblock`, undefined, accessCookie(admin.session))).status).toBe(200);
      expect((await statusOf(active)).status).toBe('BLOCKED');
      expect(await prisma.auctionRevision.count({ where: { auctionId: active, actorId: admin.id } })).toBe(1);
    });

    it('VE32 refuses to publish a draft when the account is blocked while the request is in flight', async () => {
      const admin = await adminWithMfa(app);
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      const waitingForLock = async () => {
        const rows = await prisma.$queryRaw<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        return (rows[0]?.waiting ?? 0) > 0;
      };
      let published: Promise<Response> | undefined;
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: breeder.id }, data: { status: 'BLOCKED' } });
        expect(await blockSellerAuctions(tx, breeder.id, admin.id)).toEqual([]);
        let settled = false;
        published = client()
          .post(`/auctions/${draft}/publish`, undefined, accessCookie(breeder.session))
          .then((response) => {
            settled = true;
            return response;
          });
        while (!settled && !(await waitingForLock())) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      });
      const response = await published;
      expect((await statusOf(draft)).status).toBe('DRAFT');
      expect(response?.status).toBe(401);
      expect(await prisma.auctionRevision.count({ where: { auctionId: draft } })).toBe(1);
    });
  });
});
