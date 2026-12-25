import { Module } from '@nestjs/common';
import { AccountBidsController } from './account-bids.controller.js';
import { BidsController } from './bids.controller.js';
import { BidsService } from './bids.service.js';

@Module({
  controllers: [BidsController, AccountBidsController],
  providers: [BidsService],
})
export class BidsModule {}
