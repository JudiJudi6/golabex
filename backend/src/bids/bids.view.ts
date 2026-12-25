import type { AuctionStatus } from '../generated/prisma/client.js';

export type PlacedBidView = {
  bid: { id: string; amount: number; createdAt: Date };
  auction: { currentPrice: number; bidCount: number; endsAt: Date; minNextBid: number | null };
  myAlias: string;
  serverNow: Date;
};

export type BidView = { bidderAlias: string; amount: number; createdAt: Date };

export type OwnBidView = {
  auctionId: string;
  auctionTitle: string;
  amount: number;
  createdAt: Date;
  isLeading: boolean;
  auctionStatus: AuctionStatus;
};
