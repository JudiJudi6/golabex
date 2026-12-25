import { Injectable, Logger } from '@nestjs/common';
import type { AuctionStatus, PaymentStatus, Prisma, UserStatus } from '../generated/prisma/client.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { EXPIRY_BATCH_SIZE } from './payments.constants.js';
import { StripeGateway } from './stripe.gateway.js';

type LockedPayment = { buyerId: string; buyerStatus: UserStatus; status: PaymentStatus; isOverdue: boolean };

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
      WHERE p.status = 'PENDING' AND a.status = 'AWAITING_PAYMENT' AND (p.due_at <= clock_timestamp() OR u.status = 'BLOCKED')
      ORDER BY p.due_at
      LIMIT ${EXPIRY_BATCH_SIZE}`;
    await this.expireEach(candidates);
  }

  async expireOfBuyer(buyerId: string): Promise<void> {
    await this.expireEach(await this.prisma.payment.findMany({ where: { buyerId, status: 'PENDING' }, select: { id: true } }));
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
    if (auction?.status !== 'AWAITING_PAYMENT' || payment?.status !== 'PENDING') {
      return false;
    }
    if (!payment.isOverdue && payment.buyerStatus !== 'BLOCKED') {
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
    await tx.auction.update({ where: { id: auctionId }, data: { status: 'UNPAID' } });
    await this.events.record(
      {
        type: 'PAYMENT_EXPIRED',
        severity: 'WARN',
        userId: payment.buyerId,
        details: { paymentId, auctionId, reason: payment.isOverdue ? 'overdue' : 'buyer_blocked' },
      },
      tx,
    );
    return true;
  }
}
