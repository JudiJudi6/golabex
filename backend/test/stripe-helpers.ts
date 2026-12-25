import type { INestApplication } from '@nestjs/common';
import type { TestingModuleBuilder } from '@nestjs/testing';
import { AppConfig } from '../src/config/app-config.js';
import { type CheckoutRequest, type CheckoutSession, type SessionExpiry, StripeGateway } from '../src/payments/stripe.gateway.js';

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
