import { Injectable } from '@nestjs/common';
import { type AuctionViewer, canViewAuction, visibleStatus } from '../auctions/can-view-auction.js';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import { isDatabaseBusy, isDeadlock } from '../common/errors/database-errors.js';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import type { RequestContext } from '../common/http/request-context.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { bidderAliases } from './bidder-aliases.js';
import { REPEATED_REJECTIONS } from './bids.constants.js';
import type { BidView, OwnBidView, PlacedBidView } from './bids.view.js';
import { type AcceptedBid, AuctionEndedDuringBid, type BidOutcome, type BidRejection, placeBid } from './place-bid.js';
import { SuspiciousBidsService } from './suspicious-bids.service.js';

type BidRequest = { auctionId: string; amount: number };

@Injectable()
export class BidsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly afterCommit: AfterCommit,
    private readonly realtime: RealtimeService,
    private readonly mail: MailService,
    private readonly suspicious: SuspiciousBidsService,
  ) {}

  async place(user: AuthUser, bid: BidRequest, context: RequestContext): Promise<PlacedBidView> {
    const outcome = await this.attempt(user, { ...bid, ip: context.ip });
    if ('rejected' in outcome) {
      const { rejected } = outcome;
      this.afterCommit.run('bid-rejected-event', () => this.recordRejection(user, bid, rejected, context));
      throw new ApiError(rejected.code, undefined, 'details' in rejected ? rejected.details : undefined);
    }
    const { accepted } = outcome;
    const { id, auctionId, amount, bidCount, bidderAlias, minNextBid, endsAt, createdAt } = accepted;
    this.afterCommit.run('bid-broadcast', () =>
      this.realtime.bidPlaced({ auctionId, amount, bidCount, endsAt, minNextBid, bidderAlias, createdAt, serverNow: createdAt }),
    );
    this.afterCommit.run('outbid-email', () => this.notifyOutbid(accepted));
    this.afterCommit.run('suspicious-bid-check', () =>
      this.suspicious.evaluate({ auctionId, sellerId: accepted.sellerId, bidderId: user.id }, context),
    );
    return {
      bid: { id, amount, createdAt },
      auction: { currentPrice: amount, bidCount, endsAt, minNextBid },
      myAlias: bidderAlias,
      serverNow: createdAt,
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
        select: {
          id: true,
          amount: true,
          createdAt: true,
          auction: { select: { id: true, title: true, status: true, sellerId: true, highestBidId: true, highestBidderId: true } },
        },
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
        auctionStatus: visibleStatus(bid.auction, user),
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

  private async notifyOutbid(accepted: AcceptedBid): Promise<void> {
    if (accepted.previousLeaderId === null) {
      return;
    }
    const leader = await this.prisma.user.findUniqueOrThrow({
      where: { id: accepted.previousLeaderId },
      select: { email: true, status: true },
    });
    if (leader.status === 'ACTIVE') {
      const { auctionId, auctionTitle, amount } = accepted;
      await this.mail.send({ to: leader.email, template: 'outbid', data: { auctionId, auctionTitle, currentPrice: amount } });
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
