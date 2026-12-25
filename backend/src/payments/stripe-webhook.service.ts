import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { AfterCommit } from '../common/after-commit.js';
import type { RequestContext } from '../common/http/request-context.js';
import type { AuctionStatus, PaymentStatus, Prisma } from '../generated/prisma/client.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type SecurityEventInput, SecurityEventsService } from '../security-events/security-events.service.js';
import { SaleEmailsService } from './sale-emails.service.js';

type PaidSession = Pick<Stripe.Checkout.Session, 'id' | 'payment_status' | 'amount_total' | 'currency' | 'metadata' | 'payment_intent'>;

type LockedPayment = {
  id: string;
  auctionId: string;
  auctionStatus: AuctionStatus;
  buyerId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  now: Date;
};

type Refusal = Pick<SecurityEventInput, 'type' | 'severity'> & { reason: string };

const AUCTION_BLOCKED = 'auction_blocked';

function assess(session: PaidSession, payment: LockedPayment | null): { payable: LockedPayment } | { refusal: Refusal } {
  if (session.payment_status !== 'paid') {
    return { refusal: { type: 'PAYMENT_NOT_PAID', severity: 'WARN', reason: session.payment_status } };
  }
  if (payment === null) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'unknown_session' } };
  }
  if (session.metadata?.['paymentId'] !== payment.id) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'payment_id' } };
  }
  if (session.amount_total !== payment.amount || session.currency !== payment.currency) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'amount' } };
  }
  if (payment.status === 'PAID') {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'already_paid' } };
  }
  if (payment.status === 'PENDING' && payment.auctionStatus === 'BLOCKED') {
    return { refusal: { type: 'PAID_AFTER_EXPIRY', severity: 'HIGH', reason: AUCTION_BLOCKED } };
  }
  if (payment.status !== 'PENDING' || payment.auctionStatus !== 'AWAITING_PAYMENT') {
    return { refusal: { type: 'PAID_AFTER_EXPIRY', severity: 'HIGH', reason: 'payment_closed' } };
  }
  return { payable: payment };
}

@Injectable()
export class StripeWebhookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly afterCommit: AfterCommit,
    private readonly emails: SaleEmailsService,
  ) {}

  async process(event: Stripe.Event, context: RequestContext): Promise<void> {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const paidAuctionId = await this.once(event, (tx) => this.complete(tx, session, context));
      if (paidAuctionId !== null) {
        this.afterCommit.run('payment-confirmed-emails', () => this.emails.paymentConfirmed(paidAuctionId));
      }
    }
    if (event.type === 'checkout.session.expired') {
      const { id: stripeSessionId } = event.data.object;
      await this.once(event, async (tx) => {
        await tx.paymentCheckoutSession.updateMany({ where: { stripeSessionId, status: 'OPEN' }, data: { status: 'EXPIRED' } });
        return null;
      });
    }
  }

  private once(event: Stripe.Event, work: (tx: Prisma.TransactionClient) => Promise<string | null>): Promise<string | null> {
    return lockingTransaction(this.prisma, async (tx) => {
      const { id, type } = event;
      const inserted = await tx.stripeEvent.createMany({ data: { id, type }, skipDuplicates: true });
      return inserted.count === 0 ? null : work(tx);
    });
  }

  private async complete(tx: Prisma.TransactionClient, session: PaidSession, context: RequestContext): Promise<string | null> {
    const payment = await this.lockPayment(tx, session.id);
    const assessment = assess(session, payment);
    if ('refusal' in assessment) {
      const { type, severity, reason } = assessment.refusal;
      const details = { reason, stripeSessionId: session.id, ...(payment !== null && { paymentId: payment.id, auctionId: payment.auctionId }) };
      await this.events.record({ type, severity, context, userId: payment?.buyerId, details }, tx);
      if (payment !== null && reason === AUCTION_BLOCKED) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'EXPIRED' } });
        await tx.paymentCheckoutSession.update({ where: { stripeSessionId: session.id }, data: { status: 'COMPLETE' } });
      }
      return null;
    }
    const { id, auctionId, now } = assessment.payable;
    const stripePaymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : null;
    await tx.payment.update({ where: { id }, data: { status: 'PAID', paidAt: now, stripePaymentIntent } });
    await tx.auction.update({ where: { id: auctionId }, data: { status: 'PAID' } });
    await tx.paymentCheckoutSession.update({ where: { stripeSessionId: session.id }, data: { status: 'COMPLETE' } });
    return auctionId;
  }

  private async lockPayment(tx: Prisma.TransactionClient, stripeSessionId: string): Promise<LockedPayment | null> {
    const attempt = await tx.paymentCheckoutSession.findUnique({
      where: { stripeSessionId },
      select: { payment: { select: { id: true, auctionId: true } } },
    });
    if (attempt === null) {
      return null;
    }
    const { id, auctionId } = attempt.payment;
    const [auction] = await tx.$queryRaw<{ auctionStatus: AuctionStatus }[]>`
      SELECT status AS "auctionStatus" FROM auctions WHERE id = ${auctionId}::uuid FOR UPDATE`;
    const [payment] = await tx.$queryRaw<Omit<LockedPayment, 'auctionId' | 'auctionStatus'>[]>`
      SELECT id, buyer_id AS "buyerId", amount, currency, status, clock_timestamp() AS now
      FROM payments WHERE id = ${id}::uuid FOR UPDATE`;
    return auction === undefined || payment === undefined ? null : { ...payment, ...auction, auctionId };
  }
}
