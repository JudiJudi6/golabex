import { Injectable, Logger } from '@nestjs/common';
import { publicStatus } from '../auctions/can-view-auction.js';
import { AfterCommit } from '../common/after-commit.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { CLOSING_BATCH_SIZE, PAYMENT_WINDOW_MS } from './payments.constants.js';
import { SaleEmailsService } from './sale-emails.service.js';

type ExpiredAuction = { currentPrice: number; highestBidderId: string | null; now: Date };

type ClosedAuction = { status: 'AWAITING_PAYMENT' | 'ENDED_NO_BIDS'; finalPrice: number | null };

@Injectable()
export class AuctionClosingService {
  private readonly logger = new Logger(AuctionClosingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly afterCommit: AfterCommit,
    private readonly realtime: RealtimeService,
    private readonly emails: SaleEmailsService,
  ) {}

  async closeExpired(): Promise<void> {
    const candidates = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM auctions
      WHERE status = 'ACTIVE' AND ends_at <= clock_timestamp()
      ORDER BY ends_at
      LIMIT ${CLOSING_BATCH_SIZE}`;
    for (const { id } of candidates) {
      try {
        await this.close(id);
      } catch (error) {
        this.logger.error({ err: error, auctionId: id }, 'Closing the auction failed');
      }
    }
  }

  async close(auctionId: string): Promise<boolean> {
    const closed = await this.prisma.$transaction(async (tx): Promise<ClosedAuction | null> => {
      const locked = await tx.$queryRaw<ExpiredAuction[]>`
        SELECT current_price AS "currentPrice", highest_bidder_id AS "highestBidderId", clock_timestamp() AS now
        FROM auctions
        WHERE id = ${auctionId}::uuid AND status = 'ACTIVE' AND ends_at <= clock_timestamp()
        FOR UPDATE SKIP LOCKED`;
      const auction = locked[0];
      if (auction === undefined) {
        return null;
      }
      const { currentPrice, highestBidderId, now } = auction;
      if (highestBidderId === null) {
        await tx.auction.update({ where: { id: auctionId }, data: { status: 'ENDED_NO_BIDS' } });
        return { status: 'ENDED_NO_BIDS', finalPrice: null };
      }
      await tx.auction.update({ where: { id: auctionId }, data: { status: 'AWAITING_PAYMENT', winnerId: highestBidderId } });
      await tx.payment.create({
        data: { auctionId, buyerId: highestBidderId, amount: currentPrice, dueAt: new Date(now.getTime() + PAYMENT_WINDOW_MS) },
      });
      return { status: 'AWAITING_PAYMENT', finalPrice: currentPrice };
    });
    if (closed === null) {
      return false;
    }
    this.afterCommit.run('auction-ended-broadcast', () =>
      this.realtime.auctionEnded({ auctionId, status: publicStatus(closed.status), finalPrice: closed.finalPrice }),
    );
    this.afterCommit.run('auction-closed-emails', () => this.emails.auctionClosed(auctionId));
    return true;
  }
}
