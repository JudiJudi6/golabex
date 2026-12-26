import { randomBytes, randomInt } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { accessCookie, adminWithMfa, Client, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, errorOf } from './create-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const HOUR_MS = 3_600_000;
const CLOCK_TOLERANCE_MS = 5_000;

type Detail = {
  id: string;
  status: string;
  ringNumber: string;
  endsAt: string | null;
  serverNow: string;
  startingPrice: number;
  currentPrice: number;
  minNextBid: number | null;
  durationHours: number;
  isOwner: boolean | null;
  isLeading: boolean | null;
  myAlias: null;
  myPayment: null;
};

function uniqueRing(): string {
  return `PL-${String(randomInt(10_000)).padStart(4, '0')}-24-${randomInt(1_000_000)}`;
}

function draftBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ringNumber: uniqueRing(),
    breed: 'RACING_HOMER',
    sex: 'MALE',
    hatchYear: 2024,
    title: 'Racing homer from a proven line',
    description: 'Healthy and vaccinated.',
    startingPrice: 5_000,
    durationHours: 72,
    ...overrides,
  };
}

function uniqueToken(): string {
  return [...randomBytes(10)].map((byte) => String.fromCharCode(97 + (byte % 26))).join('');
}

type CatalogPage = { items: { id: string; title: string; status: string; currentPrice: number }[]; page: number; pageSize: number; total: number };

const detailOf = (response: Response) => response.body as Detail;
const catalogOf = (response: Response) => response.body as CatalogPage;
const fieldsOf = (response: Response) => (errorOf(response).fields ?? []).map((field) => field.field);

describe('Auctions: drafts and publishing', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeEach(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await app.close();
  });

  const client = () => new Client(app);
  const createDraft = (session: SessionCookies, body: Record<string, unknown> = draftBody()) =>
    client().post('/auctions', body, accessCookie(session));
  const publish = (session: SessionCookies, id: string) => client().post(`/auctions/${id}/publish`, undefined, accessCookie(session));

  async function draftOf(session: SessionCookies, body?: Record<string, unknown>): Promise<Detail> {
    const response = await createDraft(session, body);
    expect(response.status).toBe(201);
    return detailOf(response);
  }

  describe('creating a draft', () => {
    it('VX07 creates a draft without an end time, owned by the breeder, with a revision', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const body = draftBody({ ringNumber: ` ${uniqueRing().toLowerCase()} ` });
      const draft = await draftOf(breeder.session, body);
      expect(draft).toMatchObject({
        status: 'DRAFT',
        endsAt: null,
        ringNumber: (body['ringNumber'] as string).trim().toUpperCase(),
        startingPrice: 5_000,
        currentPrice: 5_000,
        minNextBid: 5_000,
        durationHours: 72,
        isOwner: true,
        isLeading: false,
        myAlias: null,
        myPayment: null,
      });
      const stored = await prisma.auction.findUniqueOrThrow({ where: { id: draft.id }, select: { sellerId: true } });
      expect(stored.sellerId).toBe(breeder.id);
      const revisions = await prisma.auctionRevision.findMany({ where: { auctionId: draft.id } });
      expect(revisions).toHaveLength(1);
      expect(revisions[0]).toMatchObject({ actorId: breeder.id, changes: { created: { title: body['title'] } } });
    });

    it('VX16 refuses a buyer with 403', async () => {
      const buyer = await signedInAs(app, 'BUYER');
      const response = await createDraft(buyer.session);
      expect(response.status).toBe(403);
      expect(errorOf(response).code).toBe('FORBIDDEN');
    });

    it.each(['endsAt', 'sellerId', 'currentPrice', 'status'])('V04 rejects %s in the body with 400', async (field) => {
      const breeder = await signedInAs(app, 'BREEDER');
      const value = field === 'currentPrice' ? 1 : field === 'sellerId' ? UNKNOWN_ID : field === 'status' ? 'ACTIVE' : new Date().toISOString();
      const response = await createDraft(breeder.session, draftBody({ [field]: value }));
      expect(response.status).toBe(400);
      expect(fieldsOf(response)).toContain(field);
      expect(await prisma.auction.count({ where: { sellerId: breeder.id } })).toBe(0);
    });

    it.each([
      [199, 400],
      [200, 201],
      [99_999_999, 201],
      [100_000_000, 400],
    ])('VE05 answers a starting price of %i grosz with %i', async (startingPrice, status) => {
      const breeder = await signedInAs(app, 'BREEDER');
      const response = await createDraft(breeder.session, draftBody({ startingPrice }));
      expect(response.status).toBe(status);
      if (status === 400) {
        expect(fieldsOf(response)).toEqual(['startingPrice']);
      }
    });

    it.each([0, 337, 1.5])('VX07 rejects durationHours %d with a field error', async (durationHours) => {
      const breeder = await signedInAs(app, 'BREEDER');
      const response = await createDraft(breeder.session, draftBody({ durationHours }));
      expect(response.status).toBe(400);
      expect(fieldsOf(response)).toContain('durationHours');
    });

    it('VX07 rejects a hatch year after the current year and before 1990', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      for (const hatchYear of [new Date().getUTCFullYear() + 1, 1989]) {
        const response = await createDraft(breeder.session, draftBody({ hatchYear }));
        expect(response.status).toBe(400);
        expect(fieldsOf(response)).toEqual(['hatchYear']);
      }
    });

    it('VX07 rejects a malformed ring number and a title with control characters', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const response = await createDraft(breeder.session, draftBody({ ringNumber: 'PL-12-24-1', title: 'Racing\u0000homer' }));
      expect(response.status).toBe(400);
      expect(fieldsOf(response).sort()).toEqual(['ringNumber', 'title']);
    });
  });

  describe('ring numbers', () => {
    it('VX07 refuses a ring number registered by another breeder', async () => {
      const first = await signedInAs(app, 'BREEDER');
      const second = await signedInAs(app, 'BREEDER');
      const body = draftBody();
      await draftOf(first.session, body);
      const response = await createDraft(second.session, body);
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('RING_NUMBER_TAKEN');
    });

    it('VX07 refuses a second listing while the pigeon is still in a draft', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const body = draftBody();
      await draftOf(breeder.session, body);
      const response = await createDraft(breeder.session, body);
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('RING_NUMBER_TAKEN');
    });

    it('VX07 lets only one of two concurrent listings of the same ring number through', async () => {
      const first = await signedInAs(app, 'BREEDER');
      const second = await signedInAs(app, 'BREEDER');
      const body = draftBody();
      const responses = await Promise.all([createDraft(first.session, body), createDraft(second.session, body)]);
      expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(errorOf(responses.find((response) => response.status === 409) as Response).code).toBe('RING_NUMBER_TAKEN');
    });

    it('VX07 relists the same pigeon after a cancelled auction and refuses changed pigeon data', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const body = draftBody();
      const first = await draftOf(breeder.session, body);
      await prisma.auction.update({ where: { id: first.id }, data: { status: 'CANCELLED', endsAt: new Date() } });
      const mismatch = await createDraft(breeder.session, { ...body, breed: 'KING' });
      expect(mismatch.status).toBe(409);
      expect(errorOf(mismatch).code).toBe('PIGEON_DATA_MISMATCH');
      const relisted = await draftOf(breeder.session, body);
      const pigeons = await prisma.auction.findMany({ where: { id: { in: [first.id, relisted.id] } }, select: { pigeonId: true } });
      expect(new Set(pigeons.map((auction) => auction.pigeonId)).size).toBe(1);
    });
  });

  describe('publishing', () => {
    it('VX07 starts the auction when published and counts the duration from publication, not creation', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      await prisma.auction.update({ where: { id: draft.id }, data: { createdAt: new Date(Date.now() - 3 * 24 * HOUR_MS) } });
      const response = await publish(breeder.session, draft.id);
      expect(response.status).toBe(200);
      const published = detailOf(response);
      expect(published.status).toBe('ACTIVE');
      const remaining = Date.parse(published.endsAt ?? '') - Date.parse(published.serverNow);
      expect(Math.abs(remaining - 72 * HOUR_MS)).toBeLessThan(CLOCK_TOLERANCE_MS);
      const revisions = await prisma.auctionRevision.findMany({ where: { auctionId: draft.id }, orderBy: { createdAt: 'asc' } });
      expect(revisions.map((revision) => Object.keys(revision.changes as object))).toEqual([['created'], ['published']]);
    });

    it('VX07 answers 404 when another breeder publishes the draft and leaves it unchanged', async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const other = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(owner.session);
      const response = await publish(other.session, draft.id);
      expect(response.status).toBe(404);
      expect(errorOf(response).code).toBe('NOT_FOUND');
      const stored = await prisma.auction.findUniqueOrThrow({ where: { id: draft.id }, select: { status: true, endsAt: true } });
      expect(stored).toEqual({ status: 'DRAFT', endsAt: null });
    });

    it('VX07 answers 404 for an unknown auction and 400 for an id that is not a UUID', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      expect((await publish(breeder.session, UNKNOWN_ID)).status).toBe(404);
      const malformed = await publish(breeder.session, 'not-a-uuid');
      expect(malformed.status).toBe(400);
      expect(fieldsOf(malformed)).toEqual(['id']);
    });

    it('VX07 refuses to publish an auction that is already active', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      expect((await publish(breeder.session, draft.id)).status).toBe(200);
      const again = await publish(breeder.session, draft.id);
      expect(again.status).toBe(409);
      expect(errorOf(again).code).toBe('AUCTION_NOT_DRAFT');
      expect(await prisma.auctionRevision.count({ where: { auctionId: draft.id } })).toBe(2);
    });
  });

  describe('catalog and detail', () => {
    const catalog = (query: string, cookies: Record<string, string> = {}) => client().get(`/auctions?${query}`, cookies);
    const detail = (id: string, cookies: Record<string, string> = {}) => client().get(`/auctions/${id}`, cookies);

    async function listing(session: SessionCookies, token: string, overrides: Record<string, unknown> = {}): Promise<string> {
      const draft = await draftOf(session, draftBody({ title: `Pigeon ${token}`, ...overrides }));
      expect((await publish(session, draft.id)).status).toBe(200);
      return draft.id;
    }

    async function setState(id: string, status: 'DRAFT' | 'ACTIVE_ENDED' | 'ENDED_NO_BIDS' | 'CANCELLED' | 'BLOCKED'): Promise<void> {
      const past = { createdAt: new Date(Date.now() - 2 * HOUR_MS), endsAt: new Date(Date.now() - HOUR_MS) };
      const data =
        status === 'DRAFT'
          ? { status, endsAt: null }
          : status === 'ACTIVE_ENDED'
            ? { status: 'ACTIVE' as const, ...past }
            : { status, ...past, blockedReason: status === 'BLOCKED' ? 'Fake ring number reported' : null };
      await prisma.auction.update({ where: { id }, data });
    }

    const idsOf = (response: Response) => catalogOf(response).items.map((item) => item.id);

    it('VX07 lists only running auctions by default and keeps drafts, blocked, cancelled and expired ones out', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const token = uniqueToken();
      const running = await listing(breeder.session, token);
      const hidden = await Promise.all(['DRAFT', 'CANCELLED', 'BLOCKED', 'ACTIVE_ENDED'].map(() => listing(breeder.session, token)));
      await setState(hidden[0] as string, 'DRAFT');
      await setState(hidden[1] as string, 'CANCELLED');
      await setState(hidden[2] as string, 'BLOCKED');
      await setState(hidden[3] as string, 'ACTIVE_ENDED');
      const response = await catalog(`q=${token}`, accessCookie(breeder.session));
      expect(response.status).toBe(200);
      expect(idsOf(response)).toEqual([running]);
      expect(catalogOf(response)).toMatchObject({ page: 1, pageSize: 20, total: 1 });
    });

    it('VX07 lists ended auctions, including active ones past their end time, under status=ENDED', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const token = uniqueToken();
      const running = await listing(breeder.session, token);
      const expired = await listing(breeder.session, token);
      const noBids = await listing(breeder.session, token);
      await setState(expired, 'ACTIVE_ENDED');
      await setState(noBids, 'ENDED_NO_BIDS');
      const response = await catalog(`q=${token}&status=ENDED`);
      expect(idsOf(response).sort()).toEqual([expired, noBids].sort());
      expect(idsOf(response)).not.toContain(running);
    });

    it('V05 returns catalog items with exactly the auctionSummary fields', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const token = uniqueToken();
      await listing(breeder.session, token);
      const item = (await catalog(`q=${token}`)).body as { items: Record<string, unknown>[] };
      expect(Object.keys(item.items[0] ?? {}).sort()).toEqual(
        ['id', 'title', 'breed', 'sex', 'hatchYear', 'currentPrice', 'bidCount', 'endsAt', 'status', 'coverPhotoUrl'].sort(),
      );
    });

    it('VX07 filters by breed, sex, hatch year, price and ring number, and sorts by price', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const token = uniqueToken();
      const cheapKing = await listing(breeder.session, token, { breed: 'KING', sex: 'FEMALE', hatchYear: 2020, startingPrice: 1_000 });
      const ring = uniqueRing();
      const dearHomer = await listing(breeder.session, token, { ringNumber: ring, hatchYear: 2023, startingPrice: 90_000 });
      expect(idsOf(await catalog(`q=${token}&breed=KING`))).toEqual([cheapKing]);
      expect(idsOf(await catalog(`q=${token}&sex=MALE`))).toEqual([dearHomer]);
      expect(idsOf(await catalog(`q=${token}&minHatchYear=2021&maxHatchYear=2023`))).toEqual([dearHomer]);
      expect(idsOf(await catalog(`q=${token}&maxPrice=1000`))).toEqual([cheapKing]);
      expect(idsOf(await catalog(`q=${token}&sort=PRICE_DESC`))).toEqual([dearHomer, cheapKing]);
      expect(idsOf(await catalog(`q=${token}&sort=PRICE_ASC`))).toEqual([cheapKing, dearHomer]);
      expect(idsOf(await catalog(`q=${encodeURIComponent(ring.toLowerCase())}`))).toEqual([dearHomer]);
      const secondPage = await catalog(`q=${token}&sort=PRICE_ASC&pageSize=1&page=2`);
      expect(idsOf(secondPage)).toEqual([dearHomer]);
      expect(catalogOf(secondPage)).toMatchObject({ page: 2, pageSize: 1, total: 2 });
    });

    it.each([`' OR 1=1 --`, `%`, `_`, `\\`, `'; DROP TABLE auctions; --`])('V33 treats %s in q as literal text', async (payload) => {
      const breeder = await signedInAs(app, 'BREEDER');
      const token = uniqueToken();
      await listing(breeder.session, token);
      const literal = await listing(breeder.session, token, { title: `Pigeon ${payload} ${token}` });
      expect(idsOf(await catalog(`q=${encodeURIComponent(`${payload} ${token}`)}`))).toEqual([literal]);
      const response = await catalog(`q=${encodeURIComponent(payload)}&status=ACTIVE`);
      expect(response.status).toBe(200);
      expect(catalogOf(response).items.every((item) => item.title.includes(payload))).toBe(true);
      expect(await prisma.auction.count()).toBeGreaterThan(0);
    });

    it.each([
      ['sort=title', 'sort'],
      ['sort=endsAt;DROP', 'sort'],
      ['status=DRAFT', 'status'],
      ['pageSize=51', 'pageSize'],
      ['page=0', 'page'],
      ['minPrice=-1', 'minPrice'],
      ['maxHatchYear=99999999999', 'maxHatchYear'],
      ['breed=EAGLE', 'breed'],
      ['sellerId=x', 'sellerId'],
      ['q=', 'q'],
    ])('V33 rejects the query %s with a field error', async (query, field) => {
      const response = await catalog(query);
      expect(response.status).toBe(400);
      expect(fieldsOf(response)).toContain(field);
    });

    it('VX07 shows a draft only to its owner', async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const other = await signedInAs(app, 'BUYER');
      const draft = await draftOf(owner.session);
      expect((await detail(draft.id)).status).toBe(404);
      const foreign = await detail(draft.id, accessCookie(other.session));
      expect(foreign.status).toBe(404);
      expect(errorOf(foreign).code).toBe('NOT_FOUND');
      const own = await detail(draft.id, accessCookie(owner.session));
      expect(own.status).toBe(200);
      expect(detailOf(own)).toMatchObject({ status: 'DRAFT', isOwner: true });
    });

    it('VX18 shows a blocked auction to its owner and to an admin with MFA, not to a guest, a buyer or an admin without MFA', async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const buyer = await signedInAs(app, 'BUYER');
      const adminWithoutMfa = await signedInAs(app, 'ADMIN');
      const admin = await adminWithMfa(app);
      const id = await listing(owner.session, uniqueToken());
      await setState(id, 'BLOCKED');
      expect((await detail(id)).status).toBe(404);
      expect((await detail(id, accessCookie(buyer.session))).status).toBe(404);
      expect((await detail(id, accessCookie(adminWithoutMfa.session))).status).toBe(404);
      expect((await detail(id, accessCookie(owner.session))).status).toBe(200);
      const seenByAdmin = await detail(id, accessCookie(admin.session));
      expect(seenByAdmin.status).toBe(200);
      expect(detailOf(seenByAdmin)).toMatchObject({ status: 'BLOCKED', isOwner: false });
    });

    it('VX18 serves a guest without a cookie and answers 401 to an invalid cookie', async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const id = await listing(owner.session, uniqueToken());
      const guest = await detail(id);
      expect(guest.status).toBe(200);
      expect(detailOf(guest)).toMatchObject({ status: 'ACTIVE', isOwner: null, isLeading: null });
      for (const response of [await detail(id, { '__Host-gx_access': 'not-a-jwt' }), await catalog('', { '__Host-gx_access': 'not-a-jwt' })]) {
        expect(response.status).toBe(401);
        expect(errorOf(response).code).toBe('UNAUTHENTICATED');
      }
    });

    it('VX08 never returns myAlias or myPayment to a guest, another user or the seller', async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const buyer = await signedInAs(app, 'BUYER');
      const id = await listing(owner.session, uniqueToken());
      await prisma.auction.update({ where: { id }, data: { status: 'UNPAID', createdAt: new Date(Date.now() - 2 * HOUR_MS), endsAt: new Date(Date.now() - HOUR_MS) } });
      for (const cookies of [{}, accessCookie(buyer.session), accessCookie(owner.session)]) {
        const response = await detail(id, cookies);
        expect(response.status).toBe(200);
        expect(detailOf(response)).toMatchObject({ myAlias: null, myPayment: null });
      }
    });

    it.each(['AWAITING_PAYMENT', 'PAID', 'UNPAID'] as const)(
      'VX08 shows %s only to the seller, the winner and an administrator with MFA',
      async (status) => {
        const [owner, winner, other] = await Promise.all([
          signedInAs(app, 'BREEDER'),
          signedInAs(app, 'BUYER'),
          signedInAs(app, 'BUYER'),
        ]);
        const admin = await adminWithMfa(app);
        const token = uniqueToken();
        const id = await listing(owner.session, token);
        const won = await prisma.bid.create({ data: { auctionId: id, bidderId: winner.id, amount: 5_000 } });
        await prisma.auction.update({
          where: { id },
          data: {
            status,
            createdAt: new Date(Date.now() - 2 * HOUR_MS),
            endsAt: new Date(Date.now() - HOUR_MS),
            bidCount: 1,
            highestBidId: won.id,
            highestBidderId: winner.id,
          },
        });
        const seenBy = async (session?: SessionCookies) =>
          detailOf(await detail(id, session === undefined ? {} : accessCookie(session))).status;
        expect([await seenBy(owner.session), await seenBy(winner.session), await seenBy(admin.session)]).toEqual([status, status, status]);
        expect([await seenBy(), await seenBy(other.session)]).toEqual(['ENDED', 'ENDED']);
        const listed = catalogOf(await catalog(`q=${token}&status=ENDED`, accessCookie(owner.session)));
        expect(listed.items.map((item) => item.status)).toEqual(['ENDED']);
      },
    );

    describe('photo URLs', () => {
      afterEach(() => {
        jest.restoreAllMocks();
      });

      async function withPhoto(session: SessionCookies, token: string): Promise<{ id: string; storageKey: string }> {
        const id = await listing(session, token);
        const storageKey = `${id}/photo.webp`;
        await prisma.auctionPhoto.create({ data: { auctionId: id, storageKey, position: 1 } });
        return { id, storageKey };
      }

      it('VX19 signs photo URLs for a visible auction in the catalog and the detail', async () => {
        const owner = await signedInAs(app, 'BREEDER');
        const token = uniqueToken();
        const { id, storageKey } = await withPhoto(owner.session, token);
        const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(() =>
          Promise.resolve(new globalThis.Response(JSON.stringify([{ error: null, path: storageKey, signedURL: `/object/sign/pigeon-photos/${storageKey}?token=t` }]))),
        );
        const signed = `https://storage.example.test/storage/v1/object/sign/pigeon-photos/${storageKey}?token=t`;
        const shown = await detail(id);
        expect(shown.status).toBe(200);
        expect(shown.body).toMatchObject({ coverPhotoUrl: signed, photos: [{ url: signed }] });
        expect(JSON.stringify(shown.body)).not.toContain('e2e-storage-key');
        expect((catalogOf(await catalog(`q=${token}`)).items[0] as { coverPhotoUrl?: string }).coverPhotoUrl).toBe(signed);
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      it('VX19 keeps reads at 200 with null URLs when storage is down', async () => {
        const owner = await signedInAs(app, 'BREEDER');
        const token = uniqueToken();
        const { id } = await withPhoto(owner.session, token);
        jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
        const shown = await detail(id);
        expect(shown.status).toBe(200);
        expect(shown.body).toMatchObject({ coverPhotoUrl: null, photos: [{ url: null }] });
        const listed = await catalog(`q=${token}`);
        expect(listed.status).toBe(200);
        expect((catalogOf(listed).items[0] as { coverPhotoUrl?: string | null }).coverPhotoUrl).toBeNull();
      });

      it('VX19 never signs photos of an auction the viewer may not see', async () => {
        const owner = await signedInAs(app, 'BREEDER');
        const { id } = await withPhoto(owner.session, uniqueToken());
        await setState(id, 'DRAFT');
        const fetchMock = jest.spyOn(globalThis, 'fetch');
        expect((await detail(id)).status).toBe(404);
        expect(fetchMock).not.toHaveBeenCalled();
      });
    });

    it('VX07 answers 404 for an unknown auction and 400 for an id that is not a UUID', async () => {
      expect((await detail(UNKNOWN_ID)).status).toBe(404);
      const malformed = await detail('1 OR 1=1');
      expect(malformed.status).toBe(400);
      expect(fieldsOf(malformed)).toEqual(['id']);
    });
  });

  describe('editing and cancelling', () => {
    const update = (session: SessionCookies, id: string, body: object) => client().patch(`/auctions/${id}`, body, accessCookie(session));
    const cancel = (session: SessionCookies, id: string) => client().post(`/auctions/${id}/cancel`, undefined, accessCookie(session));

    async function activeOf(session: SessionCookies): Promise<Detail> {
      const draft = await draftOf(session);
      expect((await publish(session, draft.id)).status).toBe(200);
      return draft;
    }

    async function addBid(auctionId: string): Promise<void> {
      const bidder = await signedInAs(app, 'BUYER');
      const bid = await prisma.bid.create({ data: { auctionId, bidderId: bidder.id, amount: 5_000 }, select: { id: true } });
      await prisma.auction.update({
        where: { id: auctionId },
        data: { bidCount: 1, highestBidId: bid.id, highestBidderId: bidder.id },
      });
    }

    async function endNow(auctionId: string): Promise<void> {
      await prisma.auction.update({
        where: { id: auctionId },
        data: { createdAt: new Date(Date.now() - 2 * HOUR_MS), endsAt: new Date(Date.now() - HOUR_MS) },
      });
    }

    const stateOf = (id: string) =>
      prisma.auction.findUniqueOrThrow({ where: { id }, select: { status: true, title: true, description: true } });

    it('VX07 edits the title and description of a draft and records only the changed fields', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      const response = await update(breeder.session, draft.id, { title: '  Young racing homer  ', description: 'Healthy and vaccinated.' });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ title: 'Young racing homer', status: 'DRAFT' });
      const revisions = await prisma.auctionRevision.findMany({ where: { auctionId: draft.id }, orderBy: { createdAt: 'asc' } });
      expect(revisions[1]?.changes).toEqual({ updated: { title: { from: 'Racing homer from a proven line', to: 'Young racing homer' } } });
      const unchanged = await update(breeder.session, draft.id, {});
      expect(unchanged.status).toBe(200);
      expect(await prisma.auctionRevision.count({ where: { auctionId: draft.id } })).toBe(2);
    });

    it('VX07 edits an active auction that has no bids yet', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const active = await activeOf(breeder.session);
      const response = await update(breeder.session, active.id, { description: 'Now with pedigree papers.' });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'ACTIVE', description: 'Now with pedigree papers.' });
    });

    it('VX20 answers 503 and changes nothing when another transaction holds the auction', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const active = await activeOf(breeder.session);
      const stored = () => prisma.auction.findUniqueOrThrow({ where: { id: active.id }, select: { title: true, description: true } });
      const before = await stored();
      let locked = (): void => undefined;
      const ready = new Promise<void>((resolve) => (locked = resolve));
      const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM auctions WHERE id = ${active.id}::uuid FOR UPDATE`;
        locked();
        await delay(3_000);
      });
      await ready;
      const response = await update(breeder.session, active.id, { title: 'Changed while locked' });
      await holder;
      expect({ status: response.status, code: errorOf(response).code }).toEqual({ status: 503, code: 'SERVICE_BUSY' });
      expect(await stored()).toEqual(before);
    });

    it('V03 answers 404 when another breeder edits or cancels the auction and leaves it unchanged', async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const other = await signedInAs(app, 'BREEDER');
      const active = await activeOf(owner.session);
      const before = await stateOf(active.id);
      for (const response of [await update(other.session, active.id, { title: 'Taken over listing' }), await cancel(other.session, active.id)]) {
        expect(response.status).toBe(404);
        expect(errorOf(response).code).toBe('NOT_FOUND');
      }
      expect(await stateOf(active.id)).toEqual(before);
      expect((await update(other.session, UNKNOWN_ID, { title: 'Unknown listing' })).status).toBe(404);
    });

    it.each(['ringNumber', 'startingPrice', 'durationHours', 'endsAt', 'status'])('V04 rejects %s in an edit with 400', async (field) => {
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      const value = field === 'startingPrice' || field === 'durationHours' ? 1 : field === 'status' ? 'ACTIVE' : 'PL-0001-24-1';
      const response = await update(breeder.session, draft.id, { [field]: value });
      expect(response.status).toBe(400);
      expect(fieldsOf(response)).toContain(field);
    });

    it('VX07 rejects a title that is too short after trimming', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      const response = await update(breeder.session, draft.id, { title: '   abc   ' });
      expect(response.status).toBe(400);
      expect(fieldsOf(response)).toEqual(['title']);
    });

    it.each(['title', 'description'])('VX07 rejects a null %s in an edit with 400', async (field) => {
      const breeder = await signedInAs(app, 'BREEDER');
      const draft = await draftOf(breeder.session);
      const response = await update(breeder.session, draft.id, { [field]: null });
      expect(response.status).toBe(400);
      expect([...new Set(fieldsOf(response))]).toEqual([field]);
    });

    it('VX07 refuses to edit or cancel once the auction has a bid', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const active = await activeOf(breeder.session);
      await addBid(active.id);
      for (const response of [await update(breeder.session, active.id, { title: 'Changed after a bid' }), await cancel(breeder.session, active.id)]) {
        expect(response.status).toBe(409);
        expect(errorOf(response).code).toBe('AUCTION_HAS_BIDS');
      }
      expect(await stateOf(active.id)).toMatchObject({ status: 'ACTIVE', title: 'Racing homer from a proven line' });
    });

    it('VX07 refuses to edit or cancel an active auction after its end time', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const active = await activeOf(breeder.session);
      await endNow(active.id);
      for (const response of [await update(breeder.session, active.id, { title: 'Changed after the end' }), await cancel(breeder.session, active.id)]) {
        expect(response.status).toBe(409);
        expect(errorOf(response).code).toBe('AUCTION_ENDED');
      }
    });

    it('VX07 cancels a draft and an active auction without bids, then refuses a second cancel', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      for (const auction of [await draftOf(breeder.session), await activeOf(breeder.session)]) {
        const response = await cancel(breeder.session, auction.id);
        expect(response.status).toBe(200);
        expect(detailOf(response).status).toBe('CANCELLED');
        expect(Date.parse(detailOf(response).endsAt ?? '')).toBeLessThanOrEqual(Date.parse(detailOf(response).serverNow));
        const again = await cancel(breeder.session, auction.id);
        expect(again.status).toBe(409);
        expect(errorOf(again).code).toBe('AUCTION_NOT_ACTIVE');
        const editAfter = await update(breeder.session, auction.id, { title: 'Edited after cancel' });
        expect(errorOf(editAfter).code).toBe('AUCTION_NOT_ACTIVE');
        const revisions = await prisma.auctionRevision.findMany({ where: { auctionId: auction.id }, orderBy: { createdAt: 'asc' } });
        expect(revisions.at(-1)?.changes).toMatchObject({ cancelled: { previousStatus: expect.any(String) as unknown } });
      }
    });

    it('VX16 refuses a buyer editing or cancelling with 403', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const buyer = await signedInAs(app, 'BUYER');
      const draft = await draftOf(breeder.session);
      expect((await update(buyer.session, draft.id, { title: 'Buyer edit attempt' })).status).toBe(403);
      expect((await cancel(buyer.session, draft.id)).status).toBe(403);
    });
  });
});
