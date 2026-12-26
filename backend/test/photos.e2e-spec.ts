import { randomBytes, randomInt } from 'node:crypto';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request, { type Response } from 'supertest';
import { PhotosService } from '../src/auctions/photos.service.js';
import { StorageService } from '../src/auctions/storage.service.js';
import { AfterCommit } from '../src/common/after-commit.js';
import type { AuthUser } from '../src/common/auth/auth-user.js';
import { ApiError } from '../src/common/errors/api-error.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { accessCookie, Client, cookieHeader, type SessionCookies, signedInAs, uniqueIp } from './auth-helpers.js';
import { createApp, errorOf, httpServer, TEST_ORIGIN, testConfig } from './create-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const SIGNED_PREFIX = 'https://storage.example.test/signed/';

type Upload = { name?: string; field?: string; buffer: Buffer; contentType?: string };
type PhotoList = { photos: { id: string; url: string | null }[] };

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

class FakeStorage {
  readonly uploaded = new Map<string, Buffer>();
  readonly removed: string[][] = [];
  failUploadAt: number | null = null;
  failRemove = false;
  private uploadCalls = 0;
  private gate: { waiting: number; reached: () => void; release: () => void; opened: Promise<void> } | null = null;

  holdUploadsUntil(waiting: number): Promise<void> {
    const opened = deferred();
    const firstHeld = deferred();
    this.gate = { waiting, reached: firstHeld.resolve, release: opened.resolve, opened: opened.promise };
    return firstHeld.promise;
  }

  async upload(storageKey: string, body: Buffer): Promise<void> {
    this.uploadCalls += 1;
    if (this.uploadCalls === this.failUploadAt) {
      throw new ApiError('STORAGE_UNAVAILABLE');
    }
    const gate = this.gate;
    if (gate !== null && gate.waiting > 0) {
      gate.waiting -= 1;
      gate.reached();
      if (gate.waiting === 0) {
        gate.release();
      }
      await gate.opened;
    }
    this.uploaded.set(storageKey, body);
  }

  remove(storageKeys: string[]): Promise<boolean> {
    this.removed.push([...storageKeys]);
    if (this.failRemove) {
      return Promise.resolve(false);
    }
    for (const key of storageKeys) {
      this.uploaded.delete(key);
    }
    return Promise.resolve(true);
  }

  signedUrls(storageKeys: string[]): Promise<Map<string, string | null>> {
    return Promise.resolve(new Map(storageKeys.map((key) => [key, `${SIGNED_PREFIX}${key}`])));
  }
}

function solid(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: { r: 120, g: 120, b: 130 } } });
}

const jpeg = (width = 64, height = 48) => solid(width, height).jpeg().toBuffer();

function uniqueRing(): string {
  return `PL-${String(randomInt(10_000)).padStart(4, '0')}-24-${randomInt(1_000_000)}`;
}

describe('Auction photos', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: FakeStorage;

  beforeEach(async () => {
    storage = new FakeStorage();
    app = await createApp(testConfig(), [], (builder) => builder.overrideProvider(StorageService).useValue(storage));
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await app.close();
  });

  const client = () => new Client(app);

  function upload(session: SessionCookies | null, auctionId: string, files: Upload[], ip = uniqueIp()) {
    let call = request(httpServer(app))
      .post(`/api/v1/auctions/${auctionId}/photos`)
      .set('Origin', TEST_ORIGIN)
      .set('X-Forwarded-For', ip)
      .set('Cookie', session === null ? '' : cookieHeader(accessCookie(session)));
    for (const [index, file] of files.entries()) {
      call = call.attach(file.field ?? 'photos', file.buffer, { filename: file.name ?? `photo-${index}.jpg`, contentType: file.contentType ?? 'image/jpeg' });
    }
    return call;
  }

  const remove = (session: SessionCookies, auctionId: string, photoId: string) =>
    request(httpServer(app))
      .delete(`/api/v1/auctions/${auctionId}/photos/${photoId}`)
      .set('Origin', TEST_ORIGIN)
      .set('X-Forwarded-For', uniqueIp())
      .set('Cookie', cookieHeader(accessCookie(session)));

  async function draftOf(session: SessionCookies): Promise<string> {
    const response = await client().post(
      '/auctions',
      {
        ringNumber: uniqueRing(),
        breed: 'RACING_HOMER',
        sex: 'MALE',
        hatchYear: 2024,
        title: 'Racing homer from a proven line',
        description: 'Healthy and vaccinated.',
        startingPrice: 5_000,
        durationHours: 72,
      },
      accessCookie(session),
    );
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  async function activeOf(session: SessionCookies): Promise<string> {
    const id = await draftOf(session);
    expect((await client().post(`/auctions/${id}/publish`, undefined, accessCookie(session))).status).toBe(200);
    return id;
  }

  async function addBid(auctionId: string): Promise<void> {
    const bidder = await signedInAs(app, 'BUYER');
    const bid = await prisma.bid.create({ data: { auctionId, bidderId: bidder.id, amount: 5_000 }, select: { id: true } });
    await prisma.auction.update({ where: { id: auctionId }, data: { bidCount: 1, highestBidId: bid.id, highestBidderId: bidder.id } });
  }

  async function photos(count: number): Promise<Upload[]> {
    return Promise.all(Array.from({ length: count }, async () => ({ buffer: await jpeg() })));
  }

  async function withPhotos(session: SessionCookies, auctionId: string, count: number): Promise<PhotoList['photos']> {
    const response = await upload(session, auctionId, await photos(count));
    expect(response.status).toBe(201);
    return (response.body as PhotoList).photos;
  }

  const rowsOf = (auctionId: string) => prisma.auctionPhoto.count({ where: { auctionId } });

  describe('uploading', () => {
    it('V03 uploads to an active auction, stores WebP under the auction and answers with signed URLs', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const response = await upload(breeder.session, auctionId, await photos(2));
      expect(response.status).toBe(201);
      const listed = (response.body as PhotoList).photos;
      expect(listed).toHaveLength(2);
      const stored = await prisma.auctionPhoto.findMany({ where: { auctionId }, orderBy: { position: 'asc' } });
      expect(stored.map((photo) => photo.position)).toEqual([1, 2]);
      expect(listed).toEqual(stored.map((photo) => ({ id: photo.id, url: `${SIGNED_PREFIX}${photo.storageKey}` })));
      for (const photo of stored) {
        expect(photo.storageKey).toMatch(new RegExp(`^${auctionId}/[0-9a-f-]{36}\\.webp$`));
        expect((await sharp(storage.uploaded.get(photo.storageKey)).metadata()).format).toBe('webp');
      }
      const revision = await prisma.auctionRevision.findFirstOrThrow({ where: { auctionId }, orderBy: { createdAt: 'desc' } });
      expect(revision).toMatchObject({ actorId: breeder.id, changes: { photosAdded: stored.map((photo) => photo.id) } });
      const detail = await client().get(`/auctions/${auctionId}`);
      expect((detail.body as PhotoList).photos).toEqual(listed);
    });

    it('V03 uploads to a draft and appends after existing photos', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await draftOf(breeder.session);
      await withPhotos(breeder.session, auctionId, 1);
      expect(await withPhotos(breeder.session, auctionId, 2)).toHaveLength(3);
      const positions = await prisma.auctionPhoto.findMany({ where: { auctionId }, select: { position: true }, orderBy: { position: 'asc' } });
      expect(positions.map((photo) => photo.position)).toEqual([1, 2, 3]);
    });

    it("V03 answers 404 for another breeder's auction and an unknown id, without touching storage", async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const other = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(owner.session);
      for (const target of [auctionId, UNKNOWN_ID]) {
        const response = await upload(other.session, target, await photos(1));
        expect(response.status).toBe(404);
        expect(errorOf(response).code).toBe('NOT_FOUND');
      }
      expect(storage.uploaded.size).toBe(0);
      expect(await rowsOf(auctionId)).toBe(0);
    });

    it('VX16 refuses a buyer with 403 and a guest with 401', async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const buyer = await signedInAs(app, 'BUYER');
      const auctionId = await activeOf(owner.session);
      expect((await upload(buyer.session, auctionId, await photos(1))).status).toBe(403);
      expect((await upload(null, auctionId, await photos(1))).status).toBe(401);
      expect(storage.uploaded.size).toBe(0);
    });

    it('VX07 refuses photos once the auction has a bid', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      await addBid(auctionId);
      const response = await upload(breeder.session, auctionId, await photos(1));
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('AUCTION_HAS_BIDS');
      expect(storage.uploaded.size).toBe(0);
    });

    it('VE24 refuses a sixth photo with PHOTO_LIMIT before transcoding or uploading', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      await withPhotos(breeder.session, auctionId, 5);
      const before = storage.uploaded.size;
      const response = await upload(breeder.session, auctionId, await photos(1));
      expect(response.status).toBe(409);
      expect(errorOf(response)).toMatchObject({ code: 'PHOTO_LIMIT', details: { limit: 5, existing: 5 } });
      expect(storage.uploaded.size).toBe(before);
      expect(await rowsOf(auctionId)).toBe(5);
    });

    it('VE24 lets only one of two concurrent uploads of three past the limit and removes the loser objects', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      await withPhotos(breeder.session, auctionId, 2);
      void storage.holdUploadsUntil(2);
      const user: AuthUser = { id: breeder.id, role: 'BREEDER', sessionId: UNKNOWN_ID, mfa: false };
      const files = await photos(3);
      const results = await Promise.allSettled([0, 1].map(() => app.get(PhotosService).add(user, auctionId, files)));
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({ code: 'PHOTO_LIMIT' });
      expect(await rowsOf(auctionId)).toBe(5);
      const keys = await prisma.auctionPhoto.findMany({ where: { auctionId }, select: { storageKey: true } });
      expect([...storage.uploaded.keys()].sort()).toEqual(keys.map((photo) => photo.storageKey).sort());
      expect(storage.removed.at(-1)).toHaveLength(3);
    });

    it('VE24 refuses a second parallel upload of the same breeder with 503 and still serves another breeder', async () => {
      const [slow, other] = [await signedInAs(app, 'BREEDER'), await signedInAs(app, 'BREEDER')];
      const [slowAuction, otherAuction] = [await activeOf(slow.session), await activeOf(other.session)];
      const held = storage.holdUploadsUntil(2);
      const first = upload(slow.session, slowAuction, await photos(1)).then((response) => response);
      await held;
      const second = await upload(slow.session, slowAuction, await photos(1));
      expect(second.status).toBe(503);
      expect(errorOf(second).code).toBe('SERVICE_BUSY');
      expect((await upload(other.session, otherAuction, await photos(1))).status).toBe(201);
      expect((await first).status).toBe(201);
      expect((await upload(slow.session, slowAuction, await photos(1))).status).toBe(201);
    });

    it('VE52 frees the upload slot when the connection breaks in the middle of the body', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      await app.listen(0);
      const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
      const broken = httpRequest({
        port,
        method: 'POST',
        path: `/api/v1/auctions/${auctionId}/photos`,
        headers: {
          origin: TEST_ORIGIN,
          cookie: cookieHeader(accessCookie(breeder.session)),
          'x-forwarded-for': uniqueIp(),
          'content-type': 'multipart/form-data; boundary=cut',
          'content-length': 100_000,
        },
      });
      broken.on('error', () => undefined);
      broken.write('--cut\r\ncontent-disposition: form-data; name="photos"; filename="a.jpg"\r\ncontent-type: image/jpeg\r\n\r\n');
      await delay(300);
      expect(errorOf(await upload(breeder.session, auctionId, await photos(1))).code).toBe('SERVICE_BUSY');
      broken.destroy();
      await delay(300);
      expect((await upload(breeder.session, auctionId, await photos(1))).status).toBe(201);
    });

    it('VE24 rejects the whole request when file 3 of 5 is not an image: 415, no objects and no rows', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const files = await photos(5);
      files[2] = { buffer: Buffer.from('<html><body>not a photo</body></html>') };
      const response = await upload(breeder.session, auctionId, files);
      expect(response.status).toBe(415);
      expect(errorOf(response)).toMatchObject({ code: 'UNSUPPORTED_IMAGE', fields: [{ field: 'photos[2]', code: 'UNSUPPORTED_IMAGE' }] });
      expect(storage.uploaded.size).toBe(0);
      expect(storage.removed).toEqual([]);
      expect(await rowsOf(auctionId)).toBe(0);
    });

    it('VE24 answers 503 when storage fails on the second upload and removes what was sent', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      storage.failUploadAt = 2;
      const response = await upload(breeder.session, auctionId, await photos(3));
      expect(response.status).toBe(503);
      expect(errorOf(response).code).toBe('STORAGE_UNAVAILABLE');
      expect(storage.removed).toHaveLength(1);
      expect(storage.removed[0]).toHaveLength(2);
      expect(storage.uploaded.size).toBe(0);
      expect(await rowsOf(auctionId)).toBe(0);
    });

    it.each([
      ['HTML', 'page.jpg', Buffer.from('<!doctype html><script>alert(document.cookie)</script>')],
      ['SVG', 'vector.jpg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>')],
      ['PDF', 'document.jpg', Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n')],
    ])('V29 refuses %s declared as image/jpeg with 415', async (_kind, name, buffer) => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const response = await upload(breeder.session, auctionId, [{ name, buffer, contentType: 'image/jpeg' }]);
      expect(response.status).toBe(415);
      expect(errorOf(response).code).toBe('UNSUPPORTED_IMAGE');
      expect(storage.uploaded.size).toBe(0);
    });

    it('V29 ignores the client file name and stores the photo under a server generated key', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await draftOf(breeder.session);
      const response = await upload(breeder.session, auctionId, [{ buffer: await jpeg(), name: '../../x.webp' }]);
      expect(response.status).toBe(201);
      const [photo] = await prisma.auctionPhoto.findMany({ where: { auctionId } });
      expect(photo?.storageKey).toMatch(new RegExp(`^${auctionId}/[0-9a-f-]{36}\\.webp$`));
    });

    it('V29 keeps multipart refused outside the photo route and refuses other content types on it', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const elsewhere = await request(httpServer(app))
        .post('/api/v1/auctions')
        .set('Origin', TEST_ORIGIN)
        .set('X-Forwarded-For', uniqueIp())
        .set('Cookie', cookieHeader(accessCookie(breeder.session)))
        .attach('photos', await jpeg(), 'photo.jpg');
      expect(elsewhere.status).toBe(415);
      expect(errorOf(elsewhere).code).toBe('UNSUPPORTED_MEDIA_TYPE');
      const plain = await request(httpServer(app))
        .post(`/api/v1/auctions/${auctionId}/photos`)
        .set('Origin', TEST_ORIGIN)
        .set('X-Forwarded-For', uniqueIp())
        .set('Cookie', cookieHeader(accessCookie(breeder.session)))
        .set('Content-Type', 'text/plain')
        .send('photos');
      expect(plain.status).toBe(415);
      expect(errorOf(plain).code).toBe('UNSUPPORTED_MEDIA_TYPE');
    });

    it('V30 stores a JPEG with EXIF GPS as WebP without metadata, with orientation applied', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const tagged = await solid(80, 40)
        .jpeg()
        .withMetadata({ orientation: 6 })
        .withExifMerge({ IFD0: { Make: 'Camera' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '50/1 3/1 0/1' } })
        .toBuffer();
      const source = await sharp(tagged).metadata();
      expect(source.orientation).toBe(6);
      expect(source.exif?.toString('latin1')).toContain('Camera');
      expect((await upload(breeder.session, auctionId, [{ buffer: tagged }])).status).toBe(201);
      const [stored] = [...storage.uploaded.values()];
      const metadata = await sharp(stored).metadata();
      expect(metadata).toMatchObject({ format: 'webp', width: 40, height: 80 });
      expect(metadata.exif).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
    });

    it('V31 answers 413 for a 6 MB file', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const response = await upload(breeder.session, auctionId, [{ buffer: randomBytes(6 * 1024 * 1024) }]);
      expect(response.status).toBe(413);
      expect(errorOf(response).code).toBe('PAYLOAD_TOO_LARGE');
      expect(storage.uploaded.size).toBe(0);
    });

    it('V31 answers 400 for six files, an unexpected file field, a text field or no file', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const responses = [
        await upload(breeder.session, auctionId, await photos(6)),
        await upload(breeder.session, auctionId, [{ field: 'avatar', buffer: await jpeg() }]),
        await upload(breeder.session, auctionId, await photos(1)).field('caption', 'hello'),
        await request(httpServer(app))
          .post(`/api/v1/auctions/${auctionId}/photos`)
          .set('Origin', TEST_ORIGIN)
          .set('X-Forwarded-For', uniqueIp())
          .set('Cookie', cookieHeader(accessCookie(breeder.session)))
          .field('note', 'x'),
      ];
      for (const response of responses) {
        expect(response.status).toBe(400);
        expect(errorOf(response).code).toBe('VALIDATION_FAILED');
      }
      expect(storage.uploaded.size).toBe(0);
      expect(await rowsOf(auctionId)).toBe(0);
    });

    it('V31 refuses a 6000 x 6000 image with 415', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const huge = await solid(6000, 6000).png({ compressionLevel: 9 }).toBuffer();
      const response = await upload(breeder.session, auctionId, [{ name: 'huge.png', buffer: huge, contentType: 'image/png' }]);
      expect(response.status).toBe(415);
      expect(errorOf(response).code).toBe('UNSUPPORTED_IMAGE');
      expect(storage.uploaded.size).toBe(0);
    });

    it('VE24 limits uploads to 20 an hour per user, whatever the address, and not for other users', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const other = await signedInAs(app, 'BREEDER');
      const auctionId = await draftOf(breeder.session);
      for (let attempt = 0; attempt < 20; attempt += 1) {
        expect((await upload(breeder.session, auctionId, [])).status).toBe(400);
      }
      const limited = await upload(breeder.session, auctionId, [], uniqueIp());
      expect(limited.status).toBe(429);
      expect(errorOf(limited).code).toBe('TOO_MANY_REQUESTS');
      expect((await upload(other.session, auctionId, await photos(1))).status).toBe(404);
    });

    it('VE10 gives two breeders behind one address separate upload limits', async () => {
      const [first, second] = [await signedInAs(app, 'BREEDER'), await signedInAs(app, 'BREEDER')];
      const auctionId = await draftOf(first.session);
      const shared = uniqueIp();
      for (let attempt = 0; attempt < 20; attempt += 1) {
        expect((await upload(first.session, auctionId, [], shared)).status).toBe(400);
      }
      expect((await upload(second.session, auctionId, await photos(1), shared)).status).toBe(404);
      const limited = await upload(first.session, auctionId, [], shared);
      expect(limited.status).toBe(429);
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(3_000);
    });
  });

  describe('removing', () => {
    it('V03 removes a photo: 204, row and revision in the transaction, object after commit', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const [first, second] = await withPhotos(breeder.session, auctionId, 2);
      const stored = await prisma.auctionPhoto.findUniqueOrThrow({ where: { id: first?.id }, select: { storageKey: true } });
      const response = await remove(breeder.session, auctionId, first?.id ?? '');
      expect(response.status).toBe(204);
      await app.get(AfterCommit).drain();
      expect(storage.removed).toEqual([[stored.storageKey]]);
      expect(storage.uploaded.has(stored.storageKey)).toBe(false);
      const left = await prisma.auctionPhoto.findMany({ where: { auctionId }, select: { id: true } });
      expect(left).toEqual([{ id: second?.id }]);
      const revision = await prisma.auctionRevision.findFirstOrThrow({ where: { auctionId }, orderBy: { createdAt: 'desc' } });
      expect(revision).toMatchObject({ actorId: breeder.id, changes: { photoRemoved: first?.id } });
    });

    it('V03 answers 204 when storage cannot remove the object, with the row already gone', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const [photo] = await withPhotos(breeder.session, auctionId, 1);
      storage.failRemove = true;
      expect((await remove(breeder.session, auctionId, photo?.id ?? '')).status).toBe(204);
      await app.get(AfterCommit).drain();
      expect(storage.removed).toHaveLength(1);
      expect(await rowsOf(auctionId)).toBe(0);
    });

    it("V03 answers 404 for another breeder's auction and for a photo of another auction", async () => {
      const owner = await signedInAs(app, 'BREEDER');
      const other = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(owner.session);
      const otherAuctionId = await activeOf(owner.session);
      const [photo] = await withPhotos(owner.session, auctionId, 1);
      const foreign = await remove(other.session, auctionId, photo?.id ?? '');
      const mismatched = await remove(owner.session, otherAuctionId, photo?.id ?? '');
      const unknown = await remove(owner.session, auctionId, UNKNOWN_ID);
      for (const response of [foreign, mismatched, unknown]) {
        expect(response.status).toBe(404);
        expect(errorOf(response).code).toBe('NOT_FOUND');
      }
      expect(await rowsOf(auctionId)).toBe(1);
      await app.get(AfterCommit).drain();
      expect(storage.removed).toEqual([]);
    });

    it('VX07 refuses to remove a photo once the auction has a bid, and rejects a malformed photo id', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const auctionId = await activeOf(breeder.session);
      const [photo] = await withPhotos(breeder.session, auctionId, 1);
      const malformed = await remove(breeder.session, auctionId, 'not-a-uuid');
      expect(malformed.status).toBe(400);
      expect((errorOf(malformed).fields ?? []).map((field) => field.field)).toEqual(['photoId']);
      await addBid(auctionId);
      const response = await remove(breeder.session, auctionId, photo?.id ?? '');
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('AUCTION_HAS_BIDS');
      expect(await rowsOf(auctionId)).toBe(1);
    });
  });

  it('VE24 keeps response bodies free of storage keys and service credentials', async () => {
    const breeder = await signedInAs(app, 'BREEDER');
    const auctionId = await activeOf(breeder.session);
    const response: Response = await upload(breeder.session, auctionId, await photos(1));
    expect(JSON.stringify(response.body)).not.toContain('storageKey');
    expect(JSON.stringify(response.body)).not.toContain('e2e-storage-key');
  });
});
