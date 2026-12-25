import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AccountAuctionsController } from './account-auctions.controller.js';
import { AdminAuctionsController } from './admin-auctions.controller.js';
import { AuctionModerationService } from './auction-moderation.service.js';
import { AuctionsController } from './auctions.controller.js';
import { AuctionsService } from './auctions.service.js';
import { PhotosService } from './photos.service.js';
import { StorageService } from './storage.service.js';

@Module({
  imports: [PaymentsModule, RealtimeModule],
  controllers: [AuctionsController, AccountAuctionsController, AdminAuctionsController],
  providers: [AuctionModerationService, AuctionsService, PhotosService, StorageService],
  exports: [AuctionModerationService],
})
export class AuctionsModule {}
