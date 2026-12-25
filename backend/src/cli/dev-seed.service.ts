import { Injectable } from '@nestjs/common';
import { passwordPolicyViolations } from '../auth/password-policy.js';
import type { AuctionStatus, PaymentStatus, PigeonBreed, PigeonSex, Prisma } from '../generated/prisma/client.js';
import { PasswordsService } from '../auth/passwords.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';

export class SeedError extends Error {}

export const SEED_ALLOWED_ENVS: ReadonlySet<string> = new Set(['development', 'test']);
export const SEED_BUYERS = ['buyer1@example.test', 'buyer2@example.test'] as const;
export const SEED_BREEDER = 'breeder1@example.test';
export const SEED_DECISION_REASON = 'seed-dev';

const SEED_APPLICATION = {
  farmName: 'Demo Loft',
  registryNumber: 'PL-DEMO-001',
  region: 'Malopolska',
  motivation: 'Demo breeder account created by seed-dev for local testing.',
} as const;

const HOUR_MS = 3_600_000;

type SeedAuction = {
  ringNumber: string;
  breed: PigeonBreed;
  sex: PigeonSex;
  hatchYear: number;
  title: string;
  status: AuctionStatus;
  startingPrice: number;
  durationHours: number;
  endsInHours: number | null;
};

export const SEED_AUCTIONS: readonly SeedAuction[] = [
  { ringNumber: 'PL-0420-24-9001', breed: 'RACING_HOMER', sex: 'MALE', hatchYear: 2024, title: 'Young racing homer, unpublished', status: 'DRAFT', startingPrice: 15_000, durationHours: 72, endsInHours: null },
  { ringNumber: 'PL-0420-23-9002', breed: 'RACING_HOMER', sex: 'MALE', hatchYear: 2023, title: 'Racing homer cock from a proven line', status: 'ACTIVE', startingPrice: 25_000, durationHours: 72, endsInHours: 2 },
  { ringNumber: 'PL-0420-24-9003', breed: 'TUMBLER', sex: 'FEMALE', hatchYear: 2024, title: 'Krakow tumbler hen', status: 'ACTIVE', startingPrice: 8_000, durationHours: 168, endsInHours: 70 },
  { ringNumber: 'PL-0420-22-9004', breed: 'KING', sex: 'MALE', hatchYear: 2022, title: 'Breeding pair founder cock', status: 'ACTIVE', startingPrice: 120_000, durationHours: 336, endsInHours: 300 },
  { ringNumber: 'PL-0420-23-9005', breed: 'FANTAIL', sex: 'MALE', hatchYear: 2023, title: 'Fantail cock, no bids last week', status: 'ENDED_NO_BIDS', startingPrice: 6_000, durationHours: 48, endsInHours: -24 },
  { ringNumber: 'PL-0420-24-9006', breed: 'RACING_HOMER', sex: 'FEMALE', hatchYear: 2024, title: 'Racing homer hen, withdrawn', status: 'CANCELLED', startingPrice: 9_000, durationHours: 72, endsInHours: -5 },
  { ringNumber: 'PL-0420-24-9007', breed: 'RACING_HOMER', sex: 'MALE', hatchYear: 2024, title: 'Racing homer cock, blocked by moderation', status: 'BLOCKED', startingPrice: 11_000, durationHours: 72, endsInHours: 30 },
];

type SeedSale = SeedAuction & { bids: readonly number[]; payment: PaymentStatus; dueInHours: number };

export const SEED_SALES: readonly SeedSale[] = [
  { ringNumber: 'PL-0420-24-9008', breed: 'RACING_HOMER', sex: 'FEMALE', hatchYear: 2024, title: 'Racing homer hen, waiting for payment', status: 'AWAITING_PAYMENT', startingPrice: 12_000, durationHours: 72, endsInHours: -2, bids: [12_000, 15_000], payment: 'PENDING', dueInHours: 70 },
  { ringNumber: 'PL-0420-23-9009', breed: 'TUMBLER', sex: 'MALE', hatchYear: 2023, title: 'Tumbler cock, sold and paid', status: 'PAID', startingPrice: 9_000, durationHours: 72, endsInHours: -48, bids: [9_000, 10_000], payment: 'PAID', dueInHours: 24 },
  { ringNumber: 'PL-0420-22-9010', breed: 'KING', sex: 'FEMALE', hatchYear: 2022, title: 'King hen, buyer did not pay', status: 'UNPAID', startingPrice: 20_000, durationHours: 72, endsInHours: -100, bids: [20_000, 25_000], payment: 'EXPIRED', dueInHours: -28 },
];

const SEED_DESCRIPTION = 'Demo auction created by seed-dev for local testing. Healthy, vaccinated, ringed.';
export const SEED_BLOCK_REASON = 'Misleading description (seed-dev)';

export type SeedReport = { part: 'accounts' | 'auctions' | 'payments' | 'ending-soon auction'; created: string[] };

const ENDING_IN_MINUTES = { min: 2, max: 60 } as const;
const ENDING_SOON_RING_PREFIX = 'PL-0421-24-';

export function assertSeedAllowed(nodeEnv: string | undefined): void {
  if (nodeEnv === undefined || !SEED_ALLOWED_ENVS.has(nodeEnv)) {
    throw new SeedError('seed-dev runs only with NODE_ENV=development or NODE_ENV=test');
  }
}

export function assertSeedPassword(password: string | undefined): string {
  const emails = [...SEED_BUYERS, SEED_BREEDER];
  if (password === undefined || password === '' || emails.some((email) => passwordPolicyViolations(password, email).length > 0)) {
    throw new SeedError('SEED_DEMO_PASSWORD is missing or too weak; run node scripts/init-env.mjs');
  }
  return password;
}

export function parseEndingIn(value: string | undefined): number | null | undefined {
  if (value === undefined) {
    return null;
  }
  const minutes = /^\d{1,2}$/.test(value) ? Number(value) : Number.NaN;
  return minutes >= ENDING_IN_MINUTES.min && minutes <= ENDING_IN_MINUTES.max ? minutes : undefined;
}

@Injectable()
export class DevSeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly events: SecurityEventsService,
  ) {}

  async seedAccounts(password: string): Promise<SeedReport> {
    const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (admin === null) {
      throw new SeedError('No admin account; create one first with node dist/cli/create-admin.js --email <email>');
    }
    if ((await this.prisma.user.findUnique({ where: { email: SEED_BREEDER }, select: { id: true } })) !== null) {
      return { part: 'accounts', created: [] };
    }
    const passwordHash = await this.passwords.hash(password);
    const verified = { passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date() } as const;
    const created = [...SEED_BUYERS, SEED_BREEDER];
    await this.prisma.$transaction(async (tx) => {
      for (const email of SEED_BUYERS) {
        await tx.user.create({ data: { email, displayName: email.split('@')[0] ?? email, ...verified } });
      }
      const breeder = await tx.user.create({ data: { email: SEED_BREEDER, displayName: 'Demo Breeder', ...verified }, select: { id: true } });
      await tx.breederApplication.create({
        data: { ...SEED_APPLICATION, userId: breeder.id, status: 'APPROVED', decidedById: admin.id, decisionReason: SEED_DECISION_REASON },
      });
      await tx.user.update({ where: { id: breeder.id }, data: { role: 'BREEDER' } });
      await this.events.record({ type: 'SEED_EXECUTED', severity: 'INFO', details: { part: 'accounts', created } }, tx);
    });
    return { part: 'accounts', created };
  }

  async seedAuctions(): Promise<SeedReport> {
    const owners = await this.demoOwners();
    if ((await this.prisma.auction.count({ where: { sellerId: owners.sellerId } })) > 0) {
      return { part: 'auctions', created: [] };
    }
    const created = SEED_AUCTIONS.map((auction) => auction.ringNumber);
    await this.prisma.$transaction(async (tx) => {
      const now = await this.databaseNow(tx);
      for (const auction of SEED_AUCTIONS) {
        await this.createAuction(tx, auction, { ...owners, now });
      }
      await this.events.record({ type: 'SEED_EXECUTED', severity: 'INFO', details: { part: 'auctions', created } }, tx);
    });
    return { part: 'auctions', created };
  }

  async seedPayments(): Promise<SeedReport> {
    const owners = await this.demoOwners();
    const created = SEED_SALES.map((sale) => sale.ringNumber);
    if ((await this.prisma.pigeon.count({ where: { ringNumber: { in: created } } })) > 0) {
      return { part: 'payments', created: [] };
    }
    const [winner, outbid] = await Promise.all(
      SEED_BUYERS.map((email) => this.prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } })),
    );
    if (winner === undefined || outbid === undefined) {
      throw new SeedError('Seed the demo accounts first');
    }
    await this.prisma.$transaction(async (tx) => {
      const now = await this.databaseNow(tx);
      for (const sale of SEED_SALES) {
        await this.createSale(tx, sale, { ...owners, now, winnerId: winner.id, outbidId: outbid.id });
      }
      await this.events.record({ type: 'SEED_EXECUTED', severity: 'INFO', details: { part: 'payments', created } }, tx);
    });
    return { part: 'payments', created };
  }

  async seedEndingSoon(minutes: number): Promise<SeedReport> {
    const owners = await this.demoOwners();
    const ringNumber = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.pigeon.count({ where: { ringNumber: { startsWith: ENDING_SOON_RING_PREFIX } } });
      const auction: SeedAuction = {
        ringNumber: `${ENDING_SOON_RING_PREFIX}${existing + 1}`,
        breed: 'RACING_HOMER',
        sex: 'FEMALE',
        hatchYear: 2024,
        title: 'Racing homer hen, ending soon',
        status: 'ACTIVE',
        startingPrice: 10_000,
        durationHours: 1,
        endsInHours: minutes / 60,
      };
      await this.createAuction(tx, auction, { ...owners, now: await this.databaseNow(tx) });
      await this.events.record({ type: 'SEED_EXECUTED', severity: 'INFO', details: { part: 'ending-soon', created: [auction.ringNumber] } }, tx);
      return auction.ringNumber;
    });
    return { part: 'ending-soon auction', created: [ringNumber] };
  }

  private async demoOwners(): Promise<{ sellerId: string; adminId: string }> {
    const [breeder, admin] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: SEED_BREEDER }, select: { id: true, role: true } }),
      this.prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } }),
    ]);
    if (breeder === null || breeder.role !== 'BREEDER' || admin === null) {
      throw new SeedError('Seed the demo accounts first');
    }
    return { sellerId: breeder.id, adminId: admin.id };
  }

  private async databaseNow(tx: Prisma.TransactionClient): Promise<Date> {
    const rows = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    return rows[0]?.now ?? new Date();
  }

  private async createSale(
    tx: Prisma.TransactionClient,
    sale: SeedSale,
    context: { sellerId: string; adminId: string; now: Date; winnerId: string; outbidId: string },
  ): Promise<void> {
    const { now, winnerId, outbidId } = context;
    const auctionId = await this.createAuction(tx, sale, context);
    const hoursFromNow = (hours: number) => new Date(now.getTime() + hours * HOUR_MS);
    const endedAt = sale.endsInHours ?? 0;
    const bidders = [outbidId, winnerId];
    for (const [index, amount] of sale.bids.entries()) {
      const bidderId = bidders[index % bidders.length] ?? winnerId;
      const bid = await tx.bid.create({
        data: { auctionId, bidderId, amount, createdAt: hoursFromNow(endedAt - sale.bids.length + index) },
        select: { id: true },
      });
      await tx.auction.update({
        where: { id: auctionId },
        data: { currentPrice: amount, bidCount: index + 1, highestBidId: bid.id, highestBidderId: bidderId },
      });
    }
    await tx.auction.update({ where: { id: auctionId }, data: { winnerId } });
    await tx.payment.create({
      data: {
        auctionId,
        buyerId: winnerId,
        amount: sale.bids.at(-1) ?? sale.startingPrice,
        status: sale.payment,
        dueAt: hoursFromNow(sale.dueInHours),
        paidAt: sale.payment === 'PAID' ? hoursFromNow(endedAt + 1) : null,
        createdAt: hoursFromNow(endedAt),
      },
    });
  }

  private async createAuction(
    tx: Prisma.TransactionClient,
    auction: SeedAuction,
    context: { sellerId: string; adminId: string; now: Date },
  ): Promise<string> {
    const { sellerId, adminId, now } = context;
    const endsAt = auction.endsInHours === null ? null : new Date(now.getTime() + auction.endsInHours * HOUR_MS);
    const createdAt = new Date((endsAt ?? now).getTime() - (auction.durationHours + 1) * HOUR_MS);
    const pigeon = await tx.pigeon.create({
      data: { ownerId: sellerId, ringNumber: auction.ringNumber, breed: auction.breed, sex: auction.sex, hatchYear: auction.hatchYear },
      select: { id: true },
    });
    const record = await tx.auction.create({
      data: {
        pigeonId: pigeon.id,
        sellerId,
        title: auction.title,
        description: SEED_DESCRIPTION,
        startingPrice: auction.startingPrice,
        currentPrice: auction.startingPrice,
        durationHours: auction.durationHours,
        status: auction.status,
        endsAt,
        createdAt,
        blockedReason: auction.status === 'BLOCKED' ? SEED_BLOCK_REASON : null,
      },
      select: { id: true },
    });
    const revisions: Prisma.AuctionRevisionCreateManyInput[] = [
      { auctionId: record.id, actorId: sellerId, createdAt, changes: { created: { title: auction.title } } },
    ];
    if (endsAt !== null) {
      const publishedAt = new Date(endsAt.getTime() - auction.durationHours * HOUR_MS);
      revisions.push({ auctionId: record.id, actorId: sellerId, createdAt: publishedAt, changes: { published: { endsAt: endsAt.toISOString() } } });
    }
    if (auction.status === 'CANCELLED' && endsAt !== null) {
      revisions.push({ auctionId: record.id, actorId: sellerId, createdAt: endsAt, changes: { cancelled: { previousStatus: 'ACTIVE' } } });
    }
    if (auction.status === 'BLOCKED') {
      revisions.push({ auctionId: record.id, actorId: adminId, createdAt: now, changes: { blocked: { previousStatus: 'ACTIVE', reason: SEED_BLOCK_REASON } } });
    }
    await tx.auctionRevision.createMany({ data: revisions });
    return record.id;
  }
}
