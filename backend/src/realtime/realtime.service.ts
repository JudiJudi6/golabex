import { Injectable } from '@nestjs/common';
import type { AuctionStatus } from '../generated/prisma/client.js';
import { AuctionsGateway, auctionRoom } from './auctions.gateway.js';

export type BidPlacedEvent = {
  auctionId: string;
  amount: number;
  bidCount: number;
  endsAt: Date;
  minNextBid: number | null;
  bidderAlias: string;
  createdAt: Date;
  serverNow: Date;
};

export type AuctionEndedEvent = { auctionId: string; status: AuctionStatus; finalPrice: number | null };

@Injectable()
export class RealtimeService {
  constructor(private readonly gateway: AuctionsGateway) {}

  bidPlaced(event: BidPlacedEvent): void {
    this.emit(event.auctionId, 'bid.placed', event);
  }

  auctionEnded(event: AuctionEndedEvent): void {
    this.emit(event.auctionId, 'auction.ended', event);
  }

  auctionBlocked(auctionId: string): void {
    this.emit(auctionId, 'auction.blocked', { auctionId });
  }

  private emit(auctionId: string, name: string, payload: object): void {
    this.gateway.namespace.to(auctionRoom(auctionId)).emit(name, payload);
  }
}
