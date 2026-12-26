import { Injectable, Logger } from '@nestjs/common';
import type { AuctionStatus, PaymentStatus, Prisma, UserStatus } from '../generated/prisma/client.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { EXPIRY_BATCH_SIZE } from './payments.constants.js';
import { StripeGateway } from './stripe.gateway.js';

type ExpiryReason = 'overdue' | 'buyer_blocked' | 'auction_blocked';

type LockedPayment = { buyerId: string; buyerStatus: UserStatus; status: PaymentStatus; isOverdue: boolean };

function expiryReason(auctionStatus: AuctionStatus | undefined, payment: LockedPayment | undefined): ExpiryReason | null {
  if (payment?.status !== 'PENDING') {
    return null;
  }
  if (auctionStatus === 'BLOCKED') {
    return 'auction_blocked';
  }
  if (auctionStatus !== 'AWAITING_PAYMENT') {
    return null;
  }
  if (payment.isOverdue) {
    return 'overdue';
  }
  return payment.buyerStatus === 'BLOCKED' ? 'buyer_blocked' : null;
}

@Injectable()
export class PaymentExpiryService {
  private readonly logger = new Logger(PaymentExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeGateway,
    private readonly events: SecurityEventsService,
  ) {}

  async expireUnpaid(): Promise<void> {
    const candidates = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id
      FROM payments p JOIN auctions a ON a.id = p.auction_id JOIN users u ON u.id = p.buyer_id
      WHERE p.status = 'PENDING'
        AND (a.status = 'BLOCKED' OR (a.status = 'AWAITING_PAYMENT' AND (p.due_at <= clock_timestamp() OR u.status = 'BLOCKED')))
      ORDER BY p.due_at
      LIMIT ${EXPIRY_BATCH_SIZE}`;
    await this.expireEach(candidates);
  }

  expireOfBuyer(buyerId: string): Promise<void> {
    return this.expirePending({ buyerId });
  }

  expireOfAuctions(auctionIds: string[]): Promise<void> {
    return this.expirePending({ auctionId: { in: auctionIds } });
  }

  async expire(paymentId: string): Promise<boolean> {
    const open = await this.prisma.paymentCheckoutSession.findMany({
      where: { paymentId, status: 'OPEN', stripeSessionId: { not: null } },
      select: { stripeSessionId: true },
    });
    const closedSessions = open.flatMap(({ stripeSessionId }) => (stripeSessionId === null ? [] : [stripeSessionId]));
    for (const sessionId of closedSessions) {
      if ((await this.stripe.expireSession(sessionId)) !== 'expired') {
        return false;
      }
    }
    return lockingTransaction(this.prisma, (tx) => this.close(tx, paymentId, closedSessions));
  }

  private async expirePending(where: Prisma.PaymentWhereInput): Promise<void> {
    await this.expireEach(await this.prisma.payment.findMany({ where: { ...where, status: 'PENDING' }, select: { id: true } }));
  }

  private async expireEach(payments: { id: string }[]): Promise<void> {
    for (const { id } of payments) {
      try {
        await this.expire(id);
      } catch (error) {
        this.logger.error({ err: error, paymentId: id }, 'Expiring the payment failed');
      }
    }
  }

  private async close(tx: Prisma.TransactionClient, paymentId: string, closedSessions: string[]): Promise<boolean> {
    const { auctionId } = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { auctionId: true } });
    const [auction] = await tx.$queryRaw<{ status: AuctionStatus }[]>`
      SELECT status FROM auctions WHERE id = ${auctionId}::uuid FOR UPDATE`;
    const [payment] = await tx.$queryRaw<LockedPayment[]>`
      SELECT p.buyer_id AS "buyerId", u.status AS "buyerStatus", p.status, p.due_at <= clock_timestamp() AS "isOverdue"
      FROM payments p JOIN users u ON u.id = p.buyer_id
      WHERE p.id = ${paymentId}::uuid
      FOR UPDATE OF p`;
    const reason = expiryReason(auction?.status, payment);
    if (payment === undefined || reason === null) {
      return false;
    }
    const openedMeanwhile = await tx.paymentCheckoutSession.count({
      where: { paymentId, status: 'OPEN', AND: [{ stripeSessionId: { not: null } }, { stripeSessionId: { notIn: closedSessions } }] },
    });
    if (openedMeanwhile > 0) {
      return false;
    }
    await tx.paymentCheckoutSession.updateMany({ where: { paymentId, status: 'OPEN' }, data: { status: 'EXPIRED' } });
    await tx.payment.update({ where: { id: paymentId }, data: { status: 'EXPIRED' } });
    if (reason !== 'auction_blocked') {
      await tx.auction.update({ where: { id: auctionId }, data: { status: 'UNPAID' } });
    }
    await this.events.record(
      {
        type: 'PAYMENT_EXPIRED',
        severity: 'WARN',
        userId: payment.buyerId,
        details: { paymentId, auctionId, reason },
      },
      tx,
    );
    return true;
  }
}
