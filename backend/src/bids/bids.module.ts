import { Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AccountBidsController } from './account-bids.controller.js';
import { BidsController } from './bids.controller.js';
import { BidsService } from './bids.service.js';

@Module({
  imports: [RealtimeModule],
  controllers: [BidsController, AccountBidsController],
  providers: [BidsService],
})
export class BidsModule {}
