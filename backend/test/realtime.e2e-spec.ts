import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomInt } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';
import { AfterCommit } from '../src/common/after-commit.js';
import type { AuctionStatus } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SecurityEventsService } from '../src/security-events/security-events.service.js';
import { accessCookie, adminWithMfa, Client, eventsOf, MailCatcher, signedInAs, uniqueIp } from './auth-helpers.js';
import { createApp, httpServer, TEST_ORIGIN, testConfig } from './create-app.js';

const HOUR_MS = 3_600_000;
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type RoomAck = { ok: boolean; code?: string };

describe('Realtime auction updates', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: MailCatcher;
  let sellerId: string;
  let sellerCookies: Record<string, string>;
  let url: string;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createApp(testConfig(), []);
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${(httpServer(app) as unknown as { address(): AddressInfo }).address().port}`;
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    mail = new MailCatcher(app);
    const seller = await signedInAs(app, 'BREEDER');
    sellerId = seller.id;
    sellerCookies = accessCookie(seller.session);
  });

  afterEach(async () => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
    await app.get(AfterCommit).drain();
    mail.fetchMock.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  function socketFrom(ip: string, options: { origin?: string; transports?: string[] } = {}): Socket {
    const socket = io(`${url}/auctions`, {
      transports: options.transports ?? ['websocket'],
      extraHeaders: { Origin: options.origin ?? TEST_ORIGIN, 'X-Forwarded-For': ip },
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    return socket;
  }

  const outcomeOf = (socket: Socket): Promise<'connected' | 'rejected'> =>
    new Promise((resolve) => {
      socket.once('connect', () => resolve('connected'));
      socket.once('connect_error', () => resolve('rejected'));
    });

  async function connected(ip = uniqueIp()): Promise<Socket> {
    const socket = socketFrom(ip);
    expect(await outcomeOf(socket)).toBe('connected');
    return socket;
  }

  const send = (socket: Socket, name: string, body: unknown): Promise<RoomAck> =>
    socket.timeout(2_000).emitWithAck(name, body) as Promise<RoomAck>;

  const eventOn = async (socket: Socket, name: string): Promise<unknown> =>
    ((await once(socket as unknown as NodeJS.EventEmitter, name, { signal: AbortSignal.timeout(2_000) })) as unknown[])[0];

  async function auctionOf(status: AuctionStatus = 'ACTIVE'): Promise<string> {
    const pigeon = await prisma.pigeon.create({
      data: {
        ownerId: sellerId,
        ringNumber: `PL-${String(randomInt(10_000)).padStart(4, '0')}-24-${randomInt(1_000_000)}`,
        breed: 'RACING_HOMER',
        sex: 'MALE',
        hatchYear: 2024,
      },
    });
    const auction = await prisma.auction.create({
      data: {
        pigeonId: pigeon.id,
        sellerId,
        title: 'Racing homer',
        description: 'Healthy and vaccinated.',
        startingPrice: 5_000,
        currentPrice: 5_000,
        durationHours: 72,
        status,
        endsAt: new Date(Date.now() + HOUR_MS),
      },
    });
    return auction.id;
  }

  describe('handshake', () => {
    it('V42 rejects a foreign Origin and records it', async () => {
      const ip = uniqueIp();
      expect(await outcomeOf(socketFrom(ip, { origin: 'https://evil.example' }))).toBe('rejected');
      await app.get(SecurityEventsService).flush(true);
      expect((await eventsOf(app, { ip, type: 'ORIGIN_REJECTED' })).length).toBeGreaterThan(0);
    });

    it('V42 accepts the application Origin and refuses long polling', async () => {
      expect(await outcomeOf(socketFrom(uniqueIp()))).toBe('connected');
      expect(await outcomeOf(socketFrom(uniqueIp(), { transports: ['polling'] }))).toBe('rejected');
    });

    it('VX10 rejects the 21st connection from one address until another one closes', async () => {
      const ip = uniqueIp();
      const open = await Promise.all(Array.from({ length: 20 }, () => connected(ip)));
      expect(await outcomeOf(socketFrom(ip))).toBe('rejected');
      expect(await outcomeOf(socketFrom(uniqueIp()))).toBe('connected');
      open[0]?.disconnect();
      const deadline = Date.now() + 2_000;
      let outcome = await outcomeOf(socketFrom(ip));
      while (outcome === 'rejected' && Date.now() < deadline) {
        outcome = await outcomeOf(socketFrom(ip));
      }
      expect(outcome).toBe('connected');
    });

    it('V42 closes the connection after a message larger than 1 KB', async () => {
      const socket = await connected();
      const closed = eventOn(socket, 'disconnect');
      socket.emit('join', { auctionId: 'x'.repeat(2_000) });
      expect(await closed).toBe('transport close');
    });
  });

  describe('rooms', () => {
    it('V42 answers INVALID_ROOM for anything that is not an auction id', async () => {
      const socket = await connected();
      for (const body of [null, 'text', {}, { auctionId: 'not-a-uuid' }, { auctionId: [UNKNOWN_ID] }, { auctionId: { $ne: null } }]) {
        expect(await send(socket, 'join', body)).toEqual({ ok: false, code: 'INVALID_ROOM' });
        expect(await send(socket, 'leave', body)).toEqual({ ok: false, code: 'INVALID_ROOM' });
      }
    });

    it.each<AuctionStatus>(['DRAFT', 'BLOCKED', 'CANCELLED'])('VE13 answers NOT_FOUND for a %s auction', async (status) => {
      const socket = await connected();
      expect(await send(socket, 'join', { auctionId: await auctionOf(status) })).toEqual({ ok: false, code: 'NOT_FOUND' });
      expect(await send(socket, 'join', { auctionId: UNKNOWN_ID })).toEqual({ ok: false, code: 'NOT_FOUND' });
    });

    it('VX10 allows ten rooms, also for parallel joins, and frees a place after leave', async () => {
      const ids = await Promise.all(Array.from({ length: 11 }, () => auctionOf()));
      const socket = await connected();
      const answers = await Promise.all(ids.map((auctionId) => send(socket, 'join', { auctionId })));
      expect(answers.filter((answer) => answer.ok)).toHaveLength(10);
      const refused = ids[answers.findIndex((answer) => !answer.ok)];
      const joined = ids[answers.findIndex((answer) => answer.ok)];
      expect(answers.find((answer) => !answer.ok)).toEqual({ ok: false, code: 'ROOM_LIMIT' });
      expect(await send(socket, 'join', { auctionId: joined })).toEqual({ ok: true });
      expect(await send(socket, 'leave', { auctionId: joined })).toEqual({ ok: true });
      expect(await send(socket, 'join', { auctionId: refused })).toEqual({ ok: true });
    });

    it('VX10 counts joins per address, so reconnecting does not reset the limit', async () => {
      const ip = uniqueIp();
      const auctionId = await auctionOf();
      for (let reconnect = 0; reconnect < 4; reconnect += 1) {
        const socket = await connected(ip);
        for (let attempt = 0; attempt < 25; attempt += 1) {
          expect(await send(socket, 'join', { auctionId })).toEqual({ ok: true });
        }
        socket.disconnect();
      }
      expect(await send(await connected(ip), 'join', { auctionId })).toEqual({ ok: false, code: 'ROOM_LIMIT' });
      expect(await send(await connected(), 'join', { auctionId })).toEqual({ ok: true });
    });
  });

  describe('events', () => {
    it('V42 sends an accepted bid to the room of that auction only, without bidder data', async () => {
      const buyer = await signedInAs(app, 'BUYER');
      const [auctionId, otherId] = [await auctionOf(), await auctionOf()];
      const [watcher, outsider] = [await connected(), await connected()];
      await send(watcher, 'join', { auctionId });
      await send(outsider, 'join', { auctionId: otherId });
      const received: unknown[] = [];
      outsider.onAny((...event: unknown[]) => received.push(event));
      const update = eventOn(watcher, 'bid.placed');
      const response = await new Client(app).post(`/auctions/${auctionId}/bids`, { amount: 5_000 }, accessCookie(buyer.session));
      expect(response.status).toBe(201);
      const body = response.body as { bid: { createdAt: string }; auction: { endsAt: string }; serverNow: string };
      expect(await update).toEqual({
        auctionId,
        amount: 5_000,
        bidCount: 1,
        endsAt: body.auction.endsAt,
        minNextBid: 5_500,
        bidderAlias: 'Bidder 1',
        createdAt: body.bid.createdAt,
        serverNow: body.serverNow,
      });
      expect(await send(outsider, 'leave', { auctionId: otherId })).toEqual({ ok: true });
      expect(received).toEqual([]);
    });

    it('V42 sends nothing for a rejected bid and ignores events sent by a client', async () => {
      const buyer = await signedInAs(app, 'BUYER');
      const auctionId = await auctionOf();
      const [watcher, attacker] = [await connected(), await connected()];
      const received: unknown[] = [];
      watcher.onAny((...event: unknown[]) => received.push(event));
      await send(watcher, 'join', { auctionId });
      await send(attacker, 'join', { auctionId });
      attacker.emit('bid.placed', { auctionId, amount: 1 });
      await new Client(app).post(`/auctions/${auctionId}/bids`, { amount: 1 }, accessCookie(buyer.session));
      await app.get(AfterCommit).drain();
      await send(attacker, 'leave', { auctionId });
      await send(watcher, 'leave', { auctionId });
      expect(received).toEqual([]);
    });

    it('V42 tells the room that the auction was cancelled', async () => {
      const auctionId = await auctionOf();
      const watcher = await connected();
      await send(watcher, 'join', { auctionId });
      const update = eventOn(watcher, 'auction.ended');
      expect((await new Client(app).post(`/auctions/${auctionId}/cancel`, undefined, sellerCookies)).status).toBe(200);
      expect(await update).toEqual({ auctionId, status: 'CANCELLED', finalPrice: null });
    });

    it('V42 tells the room that the auction was blocked with the seller account', async () => {
      const admin = await adminWithMfa(app);
      const auctionId = await auctionOf();
      const watcher = await connected();
      await send(watcher, 'join', { auctionId });
      const update = eventOn(watcher, 'auction.blocked');
      const blocked = await new Client(app).post(`/admin/users/${sellerId}/block`, { reason: 'Never ships the birds' }, accessCookie(admin.session));
      expect(blocked.status).toBe(200);
      expect(await update).toEqual({ auctionId });
      expect(await send(await connected(), 'join', { auctionId })).toEqual({ ok: false, code: 'NOT_FOUND' });
    });
  });
});
