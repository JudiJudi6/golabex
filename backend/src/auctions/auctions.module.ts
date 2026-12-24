import { Module } from '@nestjs/common';
import { AuctionsController } from './auctions.controller.js';
import { AuctionsService } from './auctions.service.js';
import { StorageService } from './storage.service.js';

@Module({
  controllers: [AuctionsController],
  providers: [AuctionsService, StorageService],
})
export class AuctionsModule {}
