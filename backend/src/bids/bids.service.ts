import { Injectable } from '@nestjs/common';
import { canViewAuction, type AuctionViewer } from '../auctions/can-view-auction.js';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import { isDatabaseBusy, isDeadlock } from '../common/errors/database-errors.js';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import type { RequestContext } from '../common/http/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { minNextBid } from './bid-rules.js';
import { bidderAliases } from './bidder-aliases.js';
import { REPEATED_REJECTIONS } from './bids.constants.js';
import type { BidView, OwnBidView, PlacedBidView } from './bids.view.js';
import { AuctionEndedDuringBid, type BidOutcome, type BidRejection, placeBid } from './place-bid.js';

type BidRequest = { auctionId: string; amount: number };

@Injectable()
export class BidsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly afterCommit: AfterCommit,
  ) {}

  async place(user: AuthUser, bid: BidRequest, context: RequestContext): Promise<PlacedBidView> {
    const outcome = await this.attempt(user, { ...bid, ip: context.ip });
    if ('rejected' in outcome) {
      const { rejected } = outcome;
      this.afterCommit.run('bid-rejected-event', () => this.recordRejection(user, bid, rejected, context));
      throw new ApiError(rejected.code, undefined, 'details' in rejected ? rejected.details : undefined);
    }
    const { accepted } = outcome;
    const alias = (await bidderAliases(this.prisma, accepted.auctionId)).get(user.id) ?? '';
    const price = { startingPrice: accepted.startingPrice, currentPrice: accepted.amount, bidCount: accepted.bidCount };
    return {
      bid: { id: accepted.id, amount: accepted.amount, createdAt: accepted.createdAt },
      auction: {
        currentPrice: accepted.amount,
        bidCount: accepted.bidCount,
        endsAt: accepted.endsAt,
        minNextBid: minNextBid(price),
      },
      myAlias: alias,
      serverNow: accepted.createdAt,
    };
  }

  async history(auctionId: string, viewer: AuctionViewer, page: number): Promise<Page<BidView>> {
    const where = { auctionId };
    const [auction, total, bids] = await this.prisma.$transaction([
      this.prisma.auction.findUnique({ where: { id: auctionId }, select: { status: true, sellerId: true } }),
      this.prisma.bid.count({ where }),
      this.prisma.bid.findMany({
        where,
        orderBy: { amount: 'desc' },
        select: { bidderId: true, amount: true, createdAt: true },
        ...pageWindow(page),
      }),
    ]);
    if (auction === null || !canViewAuction(auction, viewer)) {
      throw new ApiError('NOT_FOUND');
    }
    const aliases = await bidderAliases(this.prisma, auctionId);
    return toPage(
      bids.map((bid) => ({ bidderAlias: aliases.get(bid.bidderId) ?? '', amount: bid.amount, createdAt: bid.createdAt })),
      page,
      total,
    );
  }

  async ownBids(user: AuthUser, page: number): Promise<Page<OwnBidView>> {
    const where = { bidderId: user.id };
    const [total, bids] = await this.prisma.$transaction([
      this.prisma.bid.count({ where }),
      this.prisma.bid.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: { id: true, amount: true, createdAt: true, auction: { select: { id: true, title: true, status: true, highestBidId: true } } },
        ...pageWindow(page),
      }),
    ]);
    return toPage(
      bids.map((bid) => ({
        auctionId: bid.auction.id,
        auctionTitle: bid.auction.title,
        amount: bid.amount,
        createdAt: bid.createdAt,
        isLeading: bid.auction.highestBidId === bid.id,
        auctionStatus: bid.auction.status,
      })),
      page,
      total,
    );
  }

  private async attempt(user: AuthUser, bid: BidRequest & { ip: string | null }, retryDeadlock = true): Promise<BidOutcome> {
    try {
      return await this.prisma.$transaction((tx) => placeBid(tx, user, bid));
    } catch (error) {
      if (error instanceof AuctionEndedDuringBid) {
        return { rejected: { code: 'AUCTION_ENDED' } };
      }
      if (isDeadlock(error)) {
        if (retryDeadlock) {
          return this.attempt(user, bid, false);
        }
        throw new ApiError('SERVICE_BUSY');
      }
      if (isDatabaseBusy(error)) {
        throw new ApiError('SERVICE_BUSY');
      }
      throw error;
    }
  }

  private async recordRejection(user: AuthUser, bid: BidRequest, rejected: BidRejection, context: RequestContext): Promise<void> {
    const recent = await this.prisma.securityEvent.count({
      where: { type: 'BID_REJECTED', userId: user.id, createdAt: { gte: new Date(Date.now() - REPEATED_REJECTIONS.windowMs) } },
    });
    await this.events.record({
      type: 'BID_REJECTED',
      severity: recent + 1 >= REPEATED_REJECTIONS.count ? 'WARN' : 'INFO',
      userId: user.id,
      context,
      details: { code: rejected.code, auctionId: bid.auctionId, amount: bid.amount },
    });
  }
}
