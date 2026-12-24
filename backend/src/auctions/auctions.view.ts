import type { AuctionStatus, PigeonBreed, PigeonSex, Prisma } from '../generated/prisma/client.js';
import { minNextBid } from './auctions.constants.js';
import type { AuctionViewer } from './can-view-auction.js';

export const AUCTION_SUMMARY_SELECT = {
  id: true,
  title: true,
  currentPrice: true,
  bidCount: true,
  endsAt: true,
  status: true,
  pigeon: { select: { breed: true, sex: true, hatchYear: true } },
  photos: { select: { storageKey: true }, orderBy: { position: 'asc' }, take: 1 },
} as const satisfies Prisma.AuctionSelect;

export const AUCTION_DETAIL_SELECT = {
  ...AUCTION_SUMMARY_SELECT,
  sellerId: true,
  highestBidderId: true,
  description: true,
  startingPrice: true,
  durationHours: true,
  pigeon: { select: { ringNumber: true, breed: true, sex: true, hatchYear: true } },
  seller: { select: { displayName: true } },
  photos: { select: { id: true, storageKey: true }, orderBy: { position: 'asc' } },
} as const satisfies Prisma.AuctionSelect;

export type AuctionSummaryRecord = Prisma.AuctionGetPayload<{ select: typeof AUCTION_SUMMARY_SELECT }>;
export type AuctionDetailRecord = Prisma.AuctionGetPayload<{ select: typeof AUCTION_DETAIL_SELECT }>;

export type PhotoUrls = ReadonlyMap<string, string | null>;

export type AuctionSummaryView = {
  id: string;
  title: string;
  breed: PigeonBreed;
  sex: PigeonSex;
  hatchYear: number;
  currentPrice: number;
  bidCount: number;
  endsAt: Date | null;
  status: AuctionStatus;
  coverPhotoUrl: string | null;
};

export type AuctionDetailView = AuctionSummaryView & {
  description: string;
  ringNumber: string;
  startingPrice: number;
  minNextBid: number | null;
  durationHours: number;
  serverNow: Date;
  seller: { displayName: string };
  photos: { id: string; url: string | null }[];
  isOwner: boolean | null;
  isLeading: boolean | null;
  myAlias: null;
  myPayment: null;
};

function photoUrl(urls: PhotoUrls, storageKey: string): string | null {
  return urls.get(storageKey) ?? null;
}

export function toAuctionSummary(record: AuctionSummaryRecord, urls: PhotoUrls): AuctionSummaryView {
  const cover = record.photos[0];
  return {
    id: record.id,
    title: record.title,
    breed: record.pigeon.breed,
    sex: record.pigeon.sex,
    hatchYear: record.pigeon.hatchYear,
    currentPrice: record.currentPrice,
    bidCount: record.bidCount,
    endsAt: record.endsAt,
    status: record.status,
    coverPhotoUrl: cover === undefined ? null : photoUrl(urls, cover.storageKey),
  };
}

export function toAuctionDetail(
  record: AuctionDetailRecord,
  context: { viewer: AuctionViewer; urls: PhotoUrls; serverNow: Date },
): AuctionDetailView {
  const { viewer, urls } = context;
  return {
    ...toAuctionSummary(record, urls),
    description: record.description,
    ringNumber: record.pigeon.ringNumber,
    startingPrice: record.startingPrice,
    minNextBid: minNextBid(record),
    durationHours: record.durationHours,
    serverNow: context.serverNow,
    seller: { displayName: record.seller.displayName },
    photos: record.photos.map((photo) => ({ id: photo.id, url: photoUrl(urls, photo.storageKey) })),
    isOwner: viewer === undefined ? null : viewer.id === record.sellerId,
    isLeading: viewer === undefined ? null : viewer.id === record.highestBidderId,
    myAlias: null,
    myPayment: null,
  };
}
