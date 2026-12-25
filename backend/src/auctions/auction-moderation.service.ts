import { Injectable } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import type { RequestContext } from '../common/http/request-context.js';
import type { AuctionStatus, Prisma, UserStatus } from '../generated/prisma/client.js';
import { PaymentExpiryService } from '../payments/payment-expiry.service.js';
import { SaleEmailsService } from '../payments/sale-emails.service.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { type BlockedAuction, blockLockedAuctions } from './block-auctions.js';

export type ModeratedAuctionView = { id: string; status: AuctionStatus; blockedReason: string | null };

export type AuctionBlock = { admin: AuthUser; reason: string; context: RequestContext };

type LockedAuction = { status: AuctionStatus; ended: boolean };

const NEVER_PUBLIC_STATUSES: readonly AuctionStatus[] = ['DRAFT', 'CANCELLED'];

@Injectable()
export class AuctionModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly afterCommit: AfterCommit,
    private readonly realtime: RealtimeService,
    private readonly payments: PaymentExpiryService,
    private readonly emails: SaleEmailsService,
  ) {}

  async block(auctionId: string, block: AuctionBlock): Promise<ModeratedAuctionView> {
    const blocked = await lockingTransaction(this.prisma, (tx) => this.blockWithin(tx, auctionId, block));
    if (blocked !== null) {
      this.announce([blocked], block.reason);
    }
    return this.view(auctionId);
  }

  async blockWithin(tx: Prisma.TransactionClient, auctionId: string, block: AuctionBlock): Promise<BlockedAuction | null> {
    const { admin, reason, context } = block;
    const { status: previousStatus } = await this.lock(tx, auctionId);
    if (previousStatus === 'BLOCKED') {
      return null;
    }
    if (NEVER_PUBLIC_STATUSES.includes(previousStatus)) {
      throw new ApiError('AUCTION_NOT_BLOCKABLE');
    }
    const blocked = { id: auctionId, previousStatus };
    const { closedReports } = await blockLockedAuctions(tx, [blocked], { actorId: admin.id, reason });
    await this.events.record(
      {
        type: 'ADMIN_ACTION',
        severity: 'WARN',
        userId: admin.id,
        context,
        details: { action: 'block_auction', auctionId, previousStatus, reason, closedReports },
      },
      tx,
    );
    return blocked;
  }

  announce(blocked: BlockedAuction[], reasonForSeller: string | null): void {
    const ids = blocked.map(({ id }) => id);
    this.afterCommit.run('auction-blocked-broadcast', () => ids.forEach((id) => this.realtime.auctionBlocked(id)));
    this.afterCommit.run('blocked-auction-payments', () => this.payments.expireOfAuctions(ids));
    for (const auction of blocked) {
      this.afterCommit.run('auction-blocked-emails', () => this.emails.auctionBlocked(auction, reasonForSeller));
    }
  }

  async unblock(admin: AuthUser, auctionId: string, context: RequestContext): Promise<ModeratedAuctionView> {
    await lockingTransaction(this.prisma, async (tx) => {
      const sellerStatus = await this.lockSeller(tx, auctionId);
      const { status, ended } = await this.lock(tx, auctionId);
      if (status !== 'BLOCKED') {
        return;
      }
      if (ended) {
        throw new ApiError('UNBLOCK_AFTER_END');
      }
      if (sellerStatus !== 'ACTIVE') {
        throw new ApiError('SELLER_NOT_ACTIVE');
      }
      await tx.auction.update({ where: { id: auctionId }, data: { status: 'ACTIVE', blockedReason: null } });
      await tx.auctionRevision.create({ data: { auctionId, actorId: admin.id, changes: { unblocked: { status: 'ACTIVE' } } } });
      await this.events.record(
        { type: 'ADMIN_ACTION', severity: 'INFO', userId: admin.id, context, details: { action: 'unblock_auction', auctionId } },
        tx,
      );
    });
    return this.view(auctionId);
  }

  private async lock(tx: Prisma.TransactionClient, auctionId: string): Promise<LockedAuction> {
    const [auction] = await tx.$queryRaw<{ status: AuctionStatus; endsAt: Date | null }[]>`
      SELECT status, ends_at AS "endsAt" FROM auctions WHERE id = ${auctionId}::uuid FOR UPDATE`;
    if (auction === undefined) {
      throw new ApiError('NOT_FOUND');
    }
    const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    return { status: auction.status, ended: auction.endsAt === null || clock === undefined || auction.endsAt <= clock.now };
  }

  private async lockSeller(tx: Prisma.TransactionClient, auctionId: string): Promise<UserStatus | undefined> {
    const [seller] = await tx.$queryRaw<{ status: UserStatus }[]>`
      SELECT u.status FROM users u JOIN auctions a ON a.seller_id = u.id WHERE a.id = ${auctionId}::uuid FOR SHARE OF u`;
    return seller?.status;
  }

  private view(auctionId: string): Promise<ModeratedAuctionView> {
    return this.prisma.auction.findUniqueOrThrow({ where: { id: auctionId }, select: { id: true, status: true, blockedReason: true } });
  }
}
