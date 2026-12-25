import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AuctionClosingService } from './auction-closing.service.js';
import { SaleEmailsService } from './sale-emails.service.js';
import { StripeGateway } from './stripe.gateway.js';

@Module({
  imports: [MailModule, RealtimeModule],
  providers: [AuctionClosingService, SaleEmailsService, StripeGateway],
  exports: [AuctionClosingService],
})
export class PaymentsModule {}
