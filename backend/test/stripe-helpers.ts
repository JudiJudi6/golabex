import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { TestingModuleBuilder } from '@nestjs/testing';
import Stripe from 'stripe';
import request from 'supertest';
import { AppConfig } from '../src/config/app-config.js';
import { type CheckoutRequest, type CheckoutSession, type SessionExpiry, StripeGateway } from '../src/payments/stripe.gateway.js';
import { uniqueIp } from './auth-helpers.js';
import { httpServer, STRIPE_WEBHOOK_SECRET } from './create-app.js';

const signer = new Stripe(`sk_test_${'e'.repeat(24)}`);

export class FakeStripeGateway extends StripeGateway {
  readonly created: CheckoutRequest[] = [];
  readonly expired: string[] = [];
  beforeCreate: () => Promise<void> = () => Promise.resolve();
  expiry: SessionExpiry = 'expired';

  reset(): void {
    this.created.length = 0;
    this.expired.length = 0;
    this.beforeCreate = () => Promise.resolve();
    this.expiry = 'expired';
  }

  override async createSession(request: CheckoutRequest): Promise<CheckoutSession> {
    this.created.push(request);
    await this.beforeCreate();
    const id = sessionIdOf(request.attemptId);
    return { id, url: `https://checkout.stripe.com/c/pay/${id}` };
  }

  override expireSession(sessionId: string): Promise<SessionExpiry> {
    this.expired.push(sessionId);
    return Promise.resolve(this.expiry);
  }
}

export function sessionIdOf(attemptId: string): string {
  return `cs_test_${attemptId}`;
}

export function withFakeStripe(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder
    .overrideProvider(StripeGateway)
    .useFactory({ factory: (config: AppConfig) => new FakeStripeGateway(config), inject: [AppConfig] });
}

export function fakeStripeOf(app: INestApplication): FakeStripeGateway {
  return app.get<StripeGateway, FakeStripeGateway>(StripeGateway);
}

export type WebhookSession = {
  id: string;
  payment_status?: string;
  amount_total?: number;
  currency?: string;
  metadata?: Record<string, string>;
  payment_intent?: string;
};

export function webhookPayload(type: string, object: WebhookSession, id = `evt_test_${randomUUID()}`): string {
  return JSON.stringify({ id, object: 'event', type, data: { object } });
}

export function signatureOf(payload: string, secret = STRIPE_WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000)): string {
  return signer.webhooks.generateTestHeaderString({ payload, secret, timestamp });
}

export function deliver(app: INestApplication, payload: string, signature: string | null = signatureOf(payload)) {
  const call = request(httpServer(app))
    .post('/api/v1/payments/stripe/webhook')
    .set('X-Forwarded-For', uniqueIp())
    .set('Content-Type', 'application/json; charset=utf-8');
  return (signature === null ? call : call.set('Stripe-Signature', signature)).send(payload);
}
