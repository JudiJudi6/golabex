import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AuctionClosingService } from './auction-closing.service.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { PaymentExpiryService } from './payment-expiry.service.js';
import { SaleEmailsService } from './sale-emails.service.js';
import { StripeGateway } from './stripe.gateway.js';
import { StripeWebhookController } from './stripe-webhook.controller.js';
import { StripeWebhookService } from './stripe-webhook.service.js';
import { WonAuctionsController } from './won-auctions.controller.js';
import { WonAuctionsService } from './won-auctions.service.js';

@Module({
  imports: [MailModule, RealtimeModule],
  controllers: [CheckoutController, StripeWebhookController, WonAuctionsController],
  providers: [AuctionClosingService, CheckoutService, PaymentExpiryService, SaleEmailsService, StripeGateway, StripeWebhookService, WonAuctionsService],
  exports: [AuctionClosingService, PaymentExpiryService, SaleEmailsService],
})
export class PaymentsModule {}
