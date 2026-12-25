import { Controller, Headers, HttpCode, Logger, Post, type RawBodyRequest, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../common/auth/public.decorator.js';
import { SkipOriginCheck } from '../common/auth/skip-origin-check.decorator.js';
import { ApiError } from '../common/errors/api-error.js';
import { requestContext } from '../common/http/request-context.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { StripeGateway } from './stripe.gateway.js';
import { StripeWebhookService } from './stripe-webhook.service.js';

@Controller('payments/stripe')
export class StripeWebhookController {
  private readonly logger = new Logger(StripeWebhookController.name);

  constructor(
    private readonly stripe: StripeGateway,
    private readonly webhook: StripeWebhookService,
    private readonly events: SecurityEventsService,
  ) {}

  @Public()
  @SkipOriginCheck()
  @HttpCode(200)
  @Post('webhook')
  async receive(@Req() request: RawBodyRequest<Request>, @Headers('stripe-signature') signature = ''): Promise<void> {
    const event = this.stripe.verifiedEvent(request.rawBody ?? Buffer.alloc(0), signature);
    if (event === null) {
      this.logger.warn(
        'Webhook signature rejected. Locally: STRIPE_WEBHOOK_SECRET does not match the forwarding stripe listen; run pnpm stripe:secret and restart backend',
      );
      await this.events.recordAggregated('WEBHOOK_SIGNATURE_INVALID', 'HIGH', requestContext(request));
      throw new ApiError('WEBHOOK_SIGNATURE_INVALID');
    }
    await this.webhook.process(event, requestContext(request));
  }
}
