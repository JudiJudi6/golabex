import { Injectable } from '@nestjs/common';
import { canViewAuction } from '../auctions/can-view-auction.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { lockActiveAccount } from '../common/auth/lock-active-account.js';
import { ApiError } from '../common/errors/api-error.js';
import type { AuctionStatus, PaymentStatus, Prisma } from '../generated/prisma/client.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CHECKOUT_REUSE_MS, CHECKOUT_SESSION_MS, URL_REUSE_MS } from './payments.constants.js';
import { type CheckoutRequest, type CheckoutSession, StripeGateway } from './stripe.gateway.js';

type LockedAuction = { status: AuctionStatus; sellerId: string; ringNumber: string };

type LockedPayment = { id: string; buyerId: string; amount: number; status: PaymentStatus; dueAt: Date; now: Date };

type PreviousSession = { attemptId: string; stripeSessionId: string };

type PreparedCheckout = { url: string } | { request: CheckoutRequest } | { previous: PreviousSession };

@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeGateway,
  ) {}

  async start(user: AuthUser, auctionId: string): Promise<{ url: string }> {
    let prepared = await lockingTransaction(this.prisma, (tx) => this.prepare(tx, user, auctionId));
    if ('previous' in prepared) {
      await this.closePrevious(prepared.previous);
      prepared = await lockingTransaction(this.prisma, (tx) => this.prepare(tx, user, auctionId));
    }
    if ('previous' in prepared) {
      throw new ApiError('SERVICE_BUSY');
    }
    if ('url' in prepared) {
      return prepared;
    }
    const session = await this.stripe.createSession(prepared.request);
    return { url: await this.store(prepared.request.attemptId, session) };
  }

  private async prepare(tx: Prisma.TransactionClient, user: AuthUser, auctionId: string): Promise<PreparedCheckout> {
    await lockActiveAccount(tx, user.id);
    const [auction] = await tx.$queryRaw<LockedAuction[]>`
      SELECT a.status, a.seller_id AS "sellerId", p.ring_number AS "ringNumber"
      FROM auctions a JOIN pigeons p ON p.id = a.pigeon_id
      WHERE a.id = ${auctionId}::uuid
      FOR UPDATE OF a`;
    const [payment] = await tx.$queryRaw<LockedPayment[]>`
      SELECT id, buyer_id AS "buyerId", amount, status, due_at AS "dueAt", clock_timestamp() AS now
      FROM payments
      WHERE auction_id = ${auctionId}::uuid
      FOR UPDATE`;
    if (auction === undefined || payment?.buyerId !== user.id || !canViewAuction(auction, user)) {
      throw new ApiError('NOT_FOUND');
    }
    if (payment.status !== 'PENDING' || auction.status !== 'AWAITING_PAYMENT') {
      throw new ApiError('PAYMENT_NOT_PENDING');
    }
    return this.currentAttempt(tx, auctionId, auction, payment);
  }

  private async currentAttempt(
    tx: Prisma.TransactionClient,
    auctionId: string,
    { ringNumber }: LockedAuction,
    { id: paymentId, amount, dueAt, now }: LockedPayment,
  ): Promise<PreparedCheckout> {
    const last = await tx.paymentCheckoutSession.findFirst({ where: { paymentId }, orderBy: { attempt: 'desc' } });
    const request = { paymentId, auctionId, amount, ringNumber };
    if (last?.status === 'OPEN') {
      const remainingMs = last.expiresAt.getTime() - now.getTime();
      if (last.url !== null && remainingMs > URL_REUSE_MS) {
        return { url: last.url };
      }
      if (last.stripeSessionId === null && remainingMs >= CHECKOUT_REUSE_MS) {
        return { request: { ...request, attemptId: last.id, expiresAt: last.expiresAt } };
      }
    }
    if (dueAt.getTime() - now.getTime() < CHECKOUT_SESSION_MS) {
      throw new ApiError('PAYMENT_WINDOW_CLOSING', undefined, { dueAt });
    }
    if (last?.status === 'OPEN' && last.stripeSessionId !== null) {
      return { previous: { attemptId: last.id, stripeSessionId: last.stripeSessionId } };
    }
    if (last?.status === 'OPEN') {
      const replaced = await tx.paymentCheckoutSession.updateMany({
        where: { id: last.id, status: 'OPEN', stripeSessionId: null },
        data: { status: 'EXPIRED' },
      });
      if (replaced.count === 0) {
        throw new ApiError('SERVICE_BUSY');
      }
    }
    const created = await tx.paymentCheckoutSession.create({
      data: { paymentId, attempt: (last?.attempt ?? 0) + 1, expiresAt: new Date(now.getTime() + CHECKOUT_SESSION_MS) },
    });
    return { request: { ...request, attemptId: created.id, expiresAt: created.expiresAt } };
  }

  private async closePrevious({ attemptId, stripeSessionId }: PreviousSession): Promise<void> {
    const state = await this.stripe.expireSession(stripeSessionId);
    if (state === 'complete') {
      throw new ApiError('PAYMENT_PROCESSING');
    }
    if (state === 'unavailable') {
      throw new ApiError('PAYMENT_PROVIDER_UNAVAILABLE');
    }
    await this.prisma.paymentCheckoutSession.updateMany({
      where: { id: attemptId, status: 'OPEN' },
      data: { status: 'EXPIRED' },
    });
  }

  private async store(attemptId: string, session: CheckoutSession): Promise<string> {
    const stored = await this.prisma.paymentCheckoutSession.updateMany({
      where: { id: attemptId, stripeSessionId: null, status: 'OPEN' },
      data: { stripeSessionId: session.id, url: session.url },
    });
    if (stored.count === 1) {
      return session.url;
    }
    const attempt = await this.prisma.paymentCheckoutSession.findUniqueOrThrow({ where: { id: attemptId } });
    if (attempt.status === 'OPEN' && attempt.stripeSessionId === session.id) {
      return session.url;
    }
    await this.stripe.expireSession(session.id);
    throw new ApiError('PAYMENT_NOT_PENDING');
  }
}
