import { Injectable } from '@nestjs/common';
import { bidderAliasOf } from '../bids/bidder-aliases.js';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { lockActiveAccount } from '../common/auth/lock-active-account.js';
import { ApiError } from '../common/errors/api-error.js';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import { type AuctionStatus, Prisma } from '../generated/prisma/client.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import type {
  AdminAuctionsQueryDto,
  CatalogQueryDto,
  CreateAuctionDto,
  OwnAuctionsQueryDto,
  UpdateAuctionDto,
} from './auctions.dto.js';
import {
  ADMIN_AUCTION_SELECT,
  type AdminAuctionView,
  AUCTION_DETAIL_SELECT,
  AUCTION_SUMMARY_SELECT,
  type AuctionDetailView,
  type AuctionSummaryView,
  OWN_AUCTION_SELECT,
  type OwnAuctionView,
  REVISION_SELECT,
  type RevisionView,
  toAdminAuction,
  toAuctionDetail,
  toAuctionSummary,
  toOwnAuction,
  toRevision,
} from './auctions.view.js';
import { type AuctionViewer, canViewAuction } from './can-view-auction.js';
import { lockEditableAuction } from './editable-auction.js';
import { StorageService } from './storage.service.js';

const RELISTABLE_STATUSES: readonly AuctionStatus[] = ['ENDED_NO_BIDS', 'UNPAID', 'CANCELLED'];

const CLOSED_STATUSES: AuctionStatus[] = ['AWAITING_PAYMENT', 'PAID', 'UNPAID', 'ENDED_NO_BIDS'];

function likeLiteral(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}

function titleOrRingSearch(q: string | undefined): Prisma.AuctionWhereInput {
  if (q === undefined) {
    return {};
  }
  const pattern = likeLiteral(q);
  return {
    OR: [
      { title: { contains: pattern, mode: 'insensitive' } },
      { pigeon: { ringNumber: { contains: pattern, mode: 'insensitive' } } },
    ],
  };
}

const LIST_ORDER: Prisma.AuctionOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'asc' }];

const CATALOG_ORDER: Record<CatalogQueryDto['sort'], Prisma.AuctionOrderByWithRelationInput[]> = {
  ENDING_SOON: [{ endsAt: 'asc' }, { id: 'asc' }],
  NEWEST: [{ createdAt: 'desc' }, { id: 'asc' }],
  PRICE_ASC: [{ currentPrice: 'asc' }, { id: 'asc' }],
  PRICE_DESC: [{ currentPrice: 'desc' }, { id: 'asc' }],
};

@Injectable()
export class AuctionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly afterCommit: AfterCommit,
    private readonly realtime: RealtimeService,
  ) {}

  async catalog(query: CatalogQueryDto): Promise<Page<AuctionSummaryView>> {
    const now = await this.databaseNow();
    const statusFilter: Prisma.AuctionWhereInput =
      query.status === 'ACTIVE'
        ? { status: 'ACTIVE', endsAt: { gt: now } }
        : { OR: [{ status: { in: CLOSED_STATUSES } }, { status: 'ACTIVE', endsAt: { lte: now } }] };
    const where: Prisma.AuctionWhereInput = {
      AND: [statusFilter, titleOrRingSearch(query.q)],
      pigeon: { breed: query.breed, sex: query.sex, hatchYear: { gte: query.minHatchYear, lte: query.maxHatchYear } },
      currentPrice: { gte: query.minPrice, lte: query.maxPrice },
    };
    const [total, records] = await this.prisma.$transaction([
      this.prisma.auction.count({ where }),
      this.prisma.auction.findMany({
        where,
        select: AUCTION_SUMMARY_SELECT,
        orderBy: CATALOG_ORDER[query.sort],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    const urls = await this.storage.signedUrls(records.flatMap((record) => record.photos.map((photo) => photo.storageKey)));
    return { items: records.map((record) => toAuctionSummary(record, urls)), page: query.page, pageSize: query.pageSize, total };
  }

  async ownAuctions(user: AuthUser, query: OwnAuctionsQueryDto): Promise<Page<OwnAuctionView>> {
    const where: Prisma.AuctionWhereInput = { sellerId: user.id, status: query.status };
    const [total, records] = await this.prisma.$transaction([
      this.prisma.auction.count({ where }),
      this.prisma.auction.findMany({ where, select: OWN_AUCTION_SELECT, orderBy: LIST_ORDER, ...pageWindow(query.page) }),
    ]);
    const urls = await this.storage.signedUrls(records.flatMap((record) => record.photos.map((photo) => photo.storageKey)));
    return toPage(
      records.map((record) => toOwnAuction(record, urls)),
      query.page,
      total,
    );
  }

  async adminAuctions(admin: AuthUser, query: AdminAuctionsQueryDto): Promise<Page<AdminAuctionView>> {
    const where: Prisma.AuctionWhereInput = { AND: [{ status: query.status }, titleOrRingSearch(query.q)] };
    const [total, records] = await this.prisma.$transaction([
      this.prisma.auction.count({ where }),
      this.prisma.auction.findMany({ where, select: ADMIN_AUCTION_SELECT, orderBy: LIST_ORDER, ...pageWindow(query.page) }),
    ]);
    const visible = records.filter((record) => canViewAuction({ status: record.status, sellerId: record.seller.id }, admin));
    const urls = await this.storage.signedUrls(visible.flatMap((record) => record.photos.map((photo) => photo.storageKey)));
    return toPage(
      records.map((record) => toAdminAuction(record, urls)),
      query.page,
      total,
    );
  }

  async revisions(auctionId: string, page: number): Promise<Page<RevisionView>> {
    const where = { auctionId };
    const [auction, total, records] = await this.prisma.$transaction([
      this.prisma.auction.findUnique({ where: { id: auctionId }, select: { id: true } }),
      this.prisma.auctionRevision.count({ where }),
      this.prisma.auctionRevision.findMany({
        where,
        select: REVISION_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
    ]);
    if (auction === null) {
      throw new ApiError('NOT_FOUND');
    }
    return toPage(records.map(toRevision), page, total);
  }

  async create(user: AuthUser, dto: CreateAuctionDto): Promise<AuctionDetailView> {
    if (dto.hatchYear > new Date().getUTCFullYear()) {
      throw new ApiError('VALIDATION_FAILED', [{ field: 'hatchYear', code: 'max' }]);
    }
    let auctionId: string;
    try {
      auctionId = await lockingTransaction(this.prisma, async (tx) => {
        const pigeonId = await this.pigeonForListing(tx, user, dto);
        const auction = await tx.auction.create({
          data: {
            pigeonId,
            sellerId: user.id,
            title: dto.title,
            description: dto.description,
            startingPrice: dto.startingPrice,
            currentPrice: dto.startingPrice,
            durationHours: dto.durationHours,
          },
          select: { id: true },
        });
        await tx.auctionRevision.create({
          data: {
            auctionId: auction.id,
            actorId: user.id,
            changes: {
              created: {
                ringNumber: dto.ringNumber,
                title: dto.title,
                description: dto.description,
                startingPrice: dto.startingPrice,
                durationHours: dto.durationHours,
              },
            },
          },
        });
        return auction.id;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiError('RING_NUMBER_TAKEN');
      }
      throw error;
    }
    return this.detail(auctionId, user);
  }

  async publish(user: AuthUser, auctionId: string): Promise<AuctionDetailView> {
    await lockingTransaction(this.prisma, async (tx) => {
      await lockActiveAccount(tx, user.id);
      const published = await tx.$queryRaw<{ ends_at: Date }[]>`
        UPDATE auctions
        SET status = 'ACTIVE', ends_at = clock_timestamp() + make_interval(hours => duration_hours)
        WHERE id = ${auctionId}::uuid AND seller_id = ${user.id}::uuid AND status = 'DRAFT'
        RETURNING ends_at`;
      const endsAt = published[0]?.ends_at;
      if (endsAt === undefined) {
        const auction = await tx.auction.findUnique({ where: { id: auctionId }, select: { sellerId: true } });
        throw new ApiError(auction?.sellerId === user.id ? 'AUCTION_NOT_DRAFT' : 'NOT_FOUND');
      }
      await tx.auctionRevision.create({
        data: { auctionId, actorId: user.id, changes: { published: { endsAt: endsAt.toISOString() } } },
      });
    });
    return this.detail(auctionId, user);
  }

  async update(user: AuthUser, auctionId: string, dto: UpdateAuctionDto): Promise<AuctionDetailView> {
    await lockingTransaction(this.prisma, async (tx) => {
      const current = await lockEditableAuction(tx, auctionId, user.id);
      const changes = Object.fromEntries(
        (['title', 'description'] as const)
          .filter((field) => dto[field] !== undefined && dto[field] !== current[field])
          .map((field) => [field, { from: current[field], to: dto[field] }]),
      );
      if (Object.keys(changes).length === 0) {
        return;
      }
      await tx.auction.update({ where: { id: auctionId }, data: { title: dto.title, description: dto.description } });
      await tx.auctionRevision.create({ data: { auctionId, actorId: user.id, changes: { updated: changes } } });
    });
    return this.detail(auctionId, user);
  }

  async cancel(user: AuthUser, auctionId: string): Promise<AuctionDetailView> {
    await lockingTransaction(this.prisma, async (tx) => {
      const current = await lockEditableAuction(tx, auctionId, user.id);
      await tx.$executeRaw`
        UPDATE auctions SET status = 'CANCELLED', ends_at = clock_timestamp() WHERE id = ${auctionId}::uuid`;
      await tx.auctionRevision.create({
        data: { auctionId, actorId: user.id, changes: { cancelled: { previousStatus: current.status } } },
      });
    });
    this.afterCommit.run('auction-cancelled-broadcast', () =>
      this.realtime.auctionEnded({ auctionId, status: 'CANCELLED', finalPrice: null }),
    );
    return this.detail(auctionId, user);
  }

  async detail(auctionId: string, viewer: AuctionViewer): Promise<AuctionDetailView> {
    const record = await this.prisma.auction.findUnique({ where: { id: auctionId }, select: AUCTION_DETAIL_SELECT });
    if (record === null || !canViewAuction(record, viewer)) {
      throw new ApiError('NOT_FOUND');
    }
    const [urls, myAlias] = await Promise.all([
      this.storage.signedUrls(record.photos.map((photo) => photo.storageKey)),
      viewer === undefined || record.bidCount === 0 ? null : bidderAliasOf(this.prisma, auctionId, viewer.id),
    ]);
    return toAuctionDetail(record, { viewer, urls, myAlias, serverNow: await this.databaseNow() });
  }

  private async pigeonForListing(tx: Prisma.TransactionClient, user: AuthUser, dto: CreateAuctionDto): Promise<string> {
    const pigeon = await tx.pigeon.findUnique({
      where: { ringNumber: dto.ringNumber },
      select: { id: true, ownerId: true, breed: true, sex: true, hatchYear: true, auctions: { select: { status: true } } },
    });
    if (pigeon === null) {
      const created = await tx.pigeon.create({
        data: { ownerId: user.id, ringNumber: dto.ringNumber, breed: dto.breed, sex: dto.sex, hatchYear: dto.hatchYear },
        select: { id: true },
      });
      return created.id;
    }
    if (pigeon.ownerId !== user.id || pigeon.auctions.some((auction) => !RELISTABLE_STATUSES.includes(auction.status))) {
      throw new ApiError('RING_NUMBER_TAKEN');
    }
    if (pigeon.breed !== dto.breed || pigeon.sex !== dto.sex || pigeon.hatchYear !== dto.hatchYear) {
      throw new ApiError('PIGEON_DATA_MISMATCH');
    }
    return pigeon.id;
  }

  private async databaseNow(): Promise<Date> {
    const rows = await this.prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    return rows[0]?.now ?? new Date();
  }
}
