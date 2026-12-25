import { Injectable, Logger } from '@nestjs/common';
import Stripe from 'stripe';
import { ApiError } from '../common/errors/api-error.js';
import { AppConfig } from '../config/app-config.js';
import { STRIPE_API_VERSION, STRIPE_TIMEOUT_MS } from './payments.constants.js';

export type CheckoutRequest = {
  attemptId: string;
  paymentId: string;
  auctionId: string;
  amount: number;
  ringNumber: string;
  expiresAt: Date;
};

export type CheckoutSession = { id: string; url: string };

export type SessionExpiry = 'expired' | 'complete' | 'unavailable';

@Injectable()
export class StripeGateway {
  private readonly logger = new Logger(StripeGateway.name);
  private readonly stripe: Stripe;

  constructor(private readonly config: AppConfig) {
    this.stripe = new Stripe(config.stripe.secretKey, {
      apiVersion: STRIPE_API_VERSION,
      timeout: STRIPE_TIMEOUT_MS,
      maxNetworkRetries: 1,
      telemetry: false,
      httpClient: Stripe.createFetchHttpClient(),
    });
  }

  async createSession(request: CheckoutRequest): Promise<CheckoutSession> {
    const { attemptId, paymentId, auctionId, amount, ringNumber, expiresAt } = request;
    try {
      const session = await this.stripe.checkout.sessions.create(
        {
          mode: 'payment',
          allowed_payment_method_types: ['card'],
          line_items: [
            { quantity: 1, price_data: { currency: 'pln', unit_amount: amount, product_data: { name: `GolabEx auction: ${ringNumber}` } } },
          ],
          client_reference_id: paymentId,
          metadata: { paymentId, auctionId, attemptId },
          success_url: `${this.config.appOrigin}/account/won?paid=${auctionId}`,
          cancel_url: `${this.config.appOrigin}/auctions/${auctionId}?checkout=cancelled`,
          expires_at: Math.floor(expiresAt.getTime() / 1000),
        },
        { idempotencyKey: `checkout-${attemptId}` },
      );
      if (session.url === null) {
        throw new Error('Stripe returned a session without a URL');
      }
      return { id: session.id, url: session.url };
    } catch (error) {
      if (this.isProviderError(error, 'checkout.sessions.create')) {
        throw new ApiError('PAYMENT_PROVIDER_UNAVAILABLE');
      }
      throw error;
    }
  }

  async expireSession(sessionId: string): Promise<SessionExpiry> {
    try {
      await this.stripe.checkout.sessions.expire(sessionId);
      return 'expired';
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        return this.closedSessionState(sessionId);
      }
      if (this.isProviderError(error, 'checkout.sessions.expire')) {
        return 'unavailable';
      }
      throw error;
    }
  }

  verifiedEvent(rawBody: Buffer, signature: string): Stripe.Event | null {
    try {
      return this.stripe.webhooks.constructEvent(rawBody, signature, this.config.stripe.webhookSecret);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
        return null;
      }
      throw error;
    }
  }

  private async closedSessionState(sessionId: string): Promise<SessionExpiry> {
    try {
      const { status } = await this.stripe.checkout.sessions.retrieve(sessionId);
      if (status === 'complete') {
        return 'complete';
      }
      return status === 'expired' ? 'expired' : 'unavailable';
    } catch (error) {
      if (this.isProviderError(error, 'checkout.sessions.retrieve')) {
        return 'unavailable';
      }
      throw error;
    }
  }

  private isProviderError(error: unknown, operation: string): boolean {
    if (!(error instanceof Stripe.errors.StripeError)) {
      return false;
    }
    const { type, code, statusCode, requestId } = error;
    this.logger.warn({ operation, type, code, statusCode, stripeRequestId: requestId }, 'Stripe call failed');
    return true;
  }
}
