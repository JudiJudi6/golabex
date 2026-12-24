import { randomInt } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { accessCookie, Client, type SessionCookies, signedInAs } from './auth-helpers.js';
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

const detailOf = (response: Response) => response.body as Detail;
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
});
