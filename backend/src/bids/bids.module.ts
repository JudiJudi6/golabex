import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AccountBidsController } from './account-bids.controller.js';
import { BidsController } from './bids.controller.js';
import { BidsService } from './bids.service.js';
import { SuspiciousBidsService } from './suspicious-bids.service.js';

@Module({
  imports: [MailModule, RealtimeModule],
  controllers: [BidsController, AccountBidsController],
  providers: [BidsService, SuspiciousBidsService],
})
export class BidsModule {}
