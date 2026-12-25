import { Module } from '@nestjs/common';
import { AuctionsGateway } from './auctions.gateway.js';
import { RealtimeService } from './realtime.service.js';

@Module({
  providers: [AuctionsGateway, RealtimeService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
