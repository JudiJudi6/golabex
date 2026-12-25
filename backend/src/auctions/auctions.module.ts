import { Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AccountAuctionsController } from './account-auctions.controller.js';
import { AdminAuctionsController } from './admin-auctions.controller.js';
import { AuctionsController } from './auctions.controller.js';
import { AuctionsService } from './auctions.service.js';
import { PhotosService } from './photos.service.js';
import { StorageService } from './storage.service.js';

@Module({
  imports: [RealtimeModule],
  controllers: [AuctionsController, AccountAuctionsController, AdminAuctionsController],
  providers: [AuctionsService, PhotosService, StorageService],
})
export class AuctionsModule {}
