import { Injectable } from '@nestjs/common';
import type { RequestContext } from '../common/http/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { NEW_ACCOUNT_RULE, SELLER_FOCUS_RULE, SHARED_IP_WINDOW_MS } from './bids.constants.js';

type SuspicionRule = 'shared_ip' | 'new_account' | 'seller_focus';

type BidFacts = { auctionId: string; sellerId: string; bidderId: string };

@Injectable()
export class SuspiciousBidsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
  ) {}

  async evaluate(bid: BidFacts, context: RequestContext): Promise<void> {
    const { auctionId, sellerId, bidderId } = bid;
    for (const rule of await this.matchedRules(bid, context.ip)) {
      const alreadyRecorded = await this.prisma.securityEvent.count({
        where: {
          type: 'SUSPICIOUS_BID',
          userId: bidderId,
          AND: [{ details: { path: ['auctionId'], equals: auctionId } }, { details: { path: ['rule'], equals: rule } }],
        },
      });
      if (alreadyRecorded === 0) {
        await this.events.record({
          type: 'SUSPICIOUS_BID',
          severity: 'WARN',
          userId: bidderId,
          context,
          details: { rule, auctionId, sellerId },
        });
      }
    }
  }

  private async matchedRules(bid: BidFacts, ip: string | null): Promise<SuspicionRule[]> {
    const { sellerId, bidderId } = bid;
    const now = Date.now();
    const [sellerSessions, bidder, bidsOnSeller, bidsTotal] = await Promise.all([
      ip === null
        ? 0
        : this.prisma.session.count({
            where: {
              userId: sellerId,
              ip,
              revokedAt: null,
              expiresAt: { gt: new Date(now) },
              createdAt: { gte: new Date(now - SHARED_IP_WINDOW_MS) },
            },
          }),
      this.prisma.user.findUniqueOrThrow({ where: { id: bidderId }, select: { createdAt: true } }),
      this.prisma.bid.count({ where: { bidderId, auction: { sellerId } } }),
      this.prisma.bid.count({ where: { bidderId } }),
    ]);
    const rules: SuspicionRule[] = [];
    if (sellerSessions > 0) {
      rules.push('shared_ip');
    }
    if (now - bidder.createdAt.getTime() < NEW_ACCOUNT_RULE.maxAgeMs && bidsOnSeller >= NEW_ACCOUNT_RULE.minBidsOnSeller) {
      rules.push('new_account');
    }
    if (bidsTotal >= SELLER_FOCUS_RULE.minBids && bidsOnSeller / bidsTotal > SELLER_FOCUS_RULE.share) {
      rules.push('seller_focus');
    }
    return rules;
  }
}
