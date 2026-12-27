import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { hasImageSignature } from '../src/auctions/image.js';
import { StorageService } from '../src/auctions/storage.service.js';
import { PasswordsService } from '../src/auth/passwords.service.js';
import { DevSeedService, SEED_AUCTIONS, SEED_BLOCK_REASON, SEED_BREEDER, SEED_BUYERS, SEED_DECISION_REASON, SEED_PHOTO_AUCTIONS, SEED_SALES, SeedError } from '../src/cli/dev-seed.service.js';
import { ApiError } from '../src/common/errors/api-error.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SecurityEventsService } from '../src/security-events/security-events.service.js';
import { accessCookie, Client, login, signedInAs } from './auth-helpers.js';
import { createApp } from './create-app.js';

const DEMO_PASSWORD = 'Zq8-local-demo-pass';
const PHOTOS_DIR = join(process.cwd(), 'seed-photos');

describe('seed-dev', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seed: DevSeedService;
  let uploaded: Map<string, Buffer>;
  let failUploadAt: number;

  beforeEach(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    uploaded = new Map();
    failUploadAt = Number.POSITIVE_INFINITY;
    const storage = app.get(StorageService);
    jest.spyOn(storage, 'upload').mockImplementation((key, body) => {
      if (uploaded.size + 1 === failUploadAt) {
        return Promise.reject(new ApiError('STORAGE_UNAVAILABLE'));
      }
      uploaded.set(key, body);
      return Promise.resolve();
    });
    jest.spyOn(storage, 'remove').mockImplementation((keys) => {
      keys.forEach((key) => uploaded.delete(key));
      return Promise.resolve(true);
    });
    seed = new DevSeedService(prisma, app.get(PasswordsService), app.get(SecurityEventsService), storage);
  });

  afterEach(async () => {
    await app.close();
  });

  it('VX03 seeds the E3 accounts once and makes the breeder only through an approved application', async () => {
    await signedInAs(app, 'ADMIN');
    await seed.seedAccounts(DEMO_PASSWORD);
    const runsBefore = await prisma.securityEvent.count({ where: { type: 'SEED_EXECUTED' } });
    const second = await seed.seedAccounts(DEMO_PASSWORD);
    expect(second.created).toEqual([]);
    expect(await prisma.securityEvent.count({ where: { type: 'SEED_EXECUTED' } })).toBe(runsBefore);
    const accounts = await prisma.user.findMany({
      where: { email: { in: [...SEED_BUYERS, SEED_BREEDER] } },
      select: { email: true, role: true, status: true },
      orderBy: { email: 'asc' },
    });
    expect(accounts).toEqual([
      { email: SEED_BREEDER, role: 'BREEDER', status: 'ACTIVE' },
      { email: SEED_BUYERS[0], role: 'BUYER', status: 'ACTIVE' },
      { email: SEED_BUYERS[1], role: 'BUYER', status: 'ACTIVE' },
    ]);
    const application = await prisma.breederApplication.findFirstOrThrow({
      where: { user: { email: SEED_BREEDER } },
      select: { status: true, decisionReason: true, decidedBy: { select: { role: true } } },
    });
    expect(application).toEqual({ status: 'APPROVED', decisionReason: SEED_DECISION_REASON, decidedBy: { role: 'ADMIN' } });
  });

  it('VX03 seeds the E4 demo auctions once, in every status, with valid times and a history', async () => {
    await signedInAs(app, 'ADMIN');
    await seed.seedAccounts(DEMO_PASSWORD);
    await seed.seedAuctions();
    const runsBefore = await prisma.securityEvent.count({ where: { type: 'SEED_EXECUTED' } });
    expect((await seed.seedAuctions()).created).toEqual([]);
    expect(await prisma.securityEvent.count({ where: { type: 'SEED_EXECUTED' } })).toBe(runsBefore);
    const auctions = await prisma.auction.findMany({
      where: { seller: { email: SEED_BREEDER } },
      select: { id: true, status: true, endsAt: true, createdAt: true, blockedReason: true, bidCount: true, pigeon: { select: { ringNumber: true } } },
    });
    expect(auctions).toHaveLength(SEED_AUCTIONS.length);
    const now = Date.now();
    for (const expected of SEED_AUCTIONS) {
      const auction = auctions.find((row) => row.pigeon.ringNumber === expected.ringNumber);
      expect(auction?.status).toBe(expected.status);
      expect(auction?.bidCount).toBe(0);
      if (expected.endsInHours === null) {
        expect(auction?.endsAt).toBeNull();
      } else {
        expect((auction?.endsAt?.getTime() ?? 0) > (auction?.createdAt.getTime() ?? 0)).toBe(true);
        expect((auction?.endsAt?.getTime() ?? 0) > now).toBe(expected.endsInHours > 0);
      }
      expect(auction?.blockedReason).toBe(expected.status === 'BLOCKED' ? SEED_BLOCK_REASON : null);
      expect(await prisma.auctionRevision.count({ where: { auctionId: auction?.id } })).toBeGreaterThan(0);
    }
    const guest = new Client(app);
    for (const auction of auctions) {
      const visible = auction.status === 'ACTIVE' || auction.status === 'ENDED_NO_BIDS';
      expect((await guest.get(`/auctions/${auction.id}`)).status).toBe(visible ? 200 : 404);
    }
    const draftRing = SEED_AUCTIONS.find((auction) => auction.status === 'DRAFT')?.ringNumber ?? '';
    expect((await guest.get(`/auctions?q=${draftRing}`)).body).toMatchObject({ total: 0 });
  });

  it('VX03 seeds one sale in every payment state once, also on top of older demo data', async () => {
    await signedInAs(app, 'ADMIN');
    await seed.seedAccounts(DEMO_PASSWORD);
    await seed.seedAuctions();
    await seed.seedPayments();
    expect((await seed.seedPayments()).created).toEqual([]);
    const session = await login(app, SEED_BUYERS[0], DEMO_PASSWORD);
    const won = (await new Client(app).get('/account/won', accessCookie(session))).body as {
      items: { title: string; finalPrice: number; payment: { status: string; dueAt: string } }[];
    };
    expect(won.items.map(({ title, finalPrice, payment }) => [title, finalPrice, payment.status])).toEqual(
      SEED_SALES.map((sale) => [sale.title, sale.bids.at(-1), sale.payment]),
    );
    expect(won.items.map(({ payment }) => new Date(payment.dueAt).getTime() > Date.now())).toEqual([true, true, false]);
    for (const sale of SEED_SALES) {
      const auction = await prisma.auction.findFirstOrThrow({ where: { pigeon: { ringNumber: sale.ringNumber } }, include: { bids: true } });
      expect(auction).toMatchObject({ status: sale.status, currentPrice: sale.bids.at(-1), bidCount: sale.bids.length });
      expect(auction.winnerId).toBe(auction.highestBidderId);
      expect(auction.bids).toHaveLength(sale.bids.length);
    }
  });

  it('VX29 leaves no auction and no object behind when the storage rejects a photo', async () => {
    await signedInAs(app, 'ADMIN');
    await seed.seedAccounts(DEMO_PASSWORD);
    const rings = { in: SEED_PHOTO_AUCTIONS.map((auction) => auction.ringNumber) };
    failUploadAt = 3;
    await expect(seed.seedPhotoAuctions(PHOTOS_DIR)).rejects.toThrow(SeedError);
    expect(uploaded.size).toBe(0);
    expect(await prisma.pigeon.count({ where: { ringNumber: rings } })).toBe(0);
  });

  it('VX29 seeds live auctions with uploaded photos once, also on top of older demo data', async () => {
    await signedInAs(app, 'ADMIN');
    await seed.seedAccounts(DEMO_PASSWORD);
    await seed.seedAuctions();
    await seed.seedPhotoAuctions(PHOTOS_DIR);
    expect((await seed.seedPhotoAuctions(PHOTOS_DIR)).created).toEqual([]);
    const auctions = await prisma.auction.findMany({
      where: { pigeon: { ringNumber: { in: SEED_PHOTO_AUCTIONS.map((auction) => auction.ringNumber) } } },
      select: { id: true, status: true, endsAt: true, photos: { select: { storageKey: true, position: true } } },
    });
    expect(auctions).toHaveLength(SEED_PHOTO_AUCTIONS.length);
    expect(uploaded.size).toBe(SEED_PHOTO_AUCTIONS.length);
    const guest = new Client(app);
    for (const auction of auctions) {
      expect(auction.status).toBe('ACTIVE');
      expect((auction.endsAt?.getTime() ?? 0) > Date.now()).toBe(true);
      expect(auction.photos).toHaveLength(1);
      const storageKey = auction.photos[0]?.storageKey ?? '';
      expect(storageKey.startsWith(`${auction.id}/`)).toBe(true);
      const image = uploaded.get(storageKey) ?? Buffer.alloc(0);
      expect(hasImageSignature(image) && image.subarray(8, 12).toString() === 'WEBP').toBe(true);
      expect((await guest.get(`/auctions/${auction.id}`)).status).toBe(200);
    }
  });

  it('VX22 adds a fresh live auction ending in the given time on every run', async () => {
    await signedInAs(app, 'ADMIN');
    await seed.seedAccounts(DEMO_PASSWORD);
    const rings = [...(await seed.seedEndingSoon(5)).created, ...(await seed.seedEndingSoon(5)).created];
    expect(new Set(rings).size).toBe(2);
    const auctions = await prisma.auction.findMany({ where: { pigeon: { ringNumber: { in: rings } } }, select: { status: true, endsAt: true } });
    expect(auctions).toHaveLength(2);
    for (const auction of auctions) {
      const minutesLeft = ((auction.endsAt?.getTime() ?? 0) - Date.now()) / 60_000;
      expect(auction.status).toBe('ACTIVE');
      expect(minutesLeft).toBeGreaterThan(4);
      expect(minutesLeft).toBeLessThan(6);
    }
  });
});
