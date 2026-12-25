import { Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AuctionClosingService } from './auction-closing.service.js';

@Module({
  imports: [RealtimeModule],
  providers: [AuctionClosingService],
  exports: [AuctionClosingService],
})
export class PaymentsModule {}
