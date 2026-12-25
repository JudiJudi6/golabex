import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AuctionClosingService } from './auction-closing.service.js';
import { SaleEmailsService } from './sale-emails.service.js';

@Module({
  imports: [MailModule, RealtimeModule],
  providers: [AuctionClosingService, SaleEmailsService],
  exports: [AuctionClosingService],
})
export class PaymentsModule {}
