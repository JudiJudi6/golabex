import { minNextBid } from '../bids/bid-rules.js';
import type { AuctionStatus, PaymentStatus, PigeonBreed, PigeonSex, Prisma, UserRole } from '../generated/prisma/client.js';
import { type AuctionViewer, publicStatus, type VisibleStatus, visibleStatus } from './can-view-auction.js';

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
  blockedReason: true,
  description: true,
  startingPrice: true,
  durationHours: true,
  pigeon: { select: { ringNumber: true, breed: true, sex: true, hatchYear: true } },
  seller: { select: { displayName: true } },
  photos: { select: { id: true, storageKey: true }, orderBy: { position: 'asc' } },
  payment: { select: { id: true, buyerId: true, status: true, dueAt: true, amount: true } },
} as const satisfies Prisma.AuctionSelect;

export const OWN_AUCTION_SELECT = {
  ...AUCTION_SUMMARY_SELECT,
  payment: { select: { status: true, dueAt: true, paidAt: true } },
} as const satisfies Prisma.AuctionSelect;

export const ADMIN_AUCTION_SELECT = {
  ...AUCTION_SUMMARY_SELECT,
  createdAt: true,
  blockedReason: true,
  pigeon: { select: { ringNumber: true, breed: true, sex: true, hatchYear: true } },
  seller: { select: { id: true, displayName: true } },
} as const satisfies Prisma.AuctionSelect;

export const REVISION_SELECT = {
  id: true,
  changes: true,
  createdAt: true,
  actor: { select: { id: true, displayName: true, role: true } },
} as const satisfies Prisma.AuctionRevisionSelect;

export type AuctionSummaryRecord = Prisma.AuctionGetPayload<{ select: typeof AUCTION_SUMMARY_SELECT }>;
export type OwnAuctionRecord = Prisma.AuctionGetPayload<{ select: typeof OWN_AUCTION_SELECT }>;
export type AdminAuctionRecord = Prisma.AuctionGetPayload<{ select: typeof ADMIN_AUCTION_SELECT }>;
export type RevisionRecord = Prisma.AuctionRevisionGetPayload<{ select: typeof REVISION_SELECT }>;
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
  status: VisibleStatus;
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
  blockedReason: string | null;
  isOwner: boolean | null;
  isLeading: boolean | null;
  myAlias: string | null;
  myPayment: { id: string; status: PaymentStatus; dueAt: Date; amount: number } | null;
};

export type OwnAuctionView = AuctionSummaryView & {
  status: AuctionStatus;
  payment: { status: PaymentStatus; dueAt: Date; paidAt: Date | null } | null;
};

export type AdminAuctionView = AuctionSummaryView & {
  status: AuctionStatus;
  ringNumber: string;
  createdAt: Date;
  blockedReason: string | null;
  seller: { id: string; displayName: string };
};

export type RevisionView = {
  id: string;
  actor: { id: string; displayName: string; role: UserRole };
  changes: Prisma.JsonValue;
  createdAt: Date;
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
    status: publicStatus(record.status),
    coverPhotoUrl: cover === undefined ? null : photoUrl(urls, cover.storageKey),
  };
}

export function toAuctionDetail(
  record: AuctionDetailRecord,
  context: { viewer: AuctionViewer; urls: PhotoUrls; myAlias: string | null; serverNow: Date },
): AuctionDetailView {
  const { viewer, urls } = context;
  return {
    ...toAuctionSummary(record, urls),
    status: visibleStatus(record, viewer),
    description: record.description,
    ringNumber: record.pigeon.ringNumber,
    startingPrice: record.startingPrice,
    minNextBid: minNextBid(record),
    durationHours: record.durationHours,
    serverNow: context.serverNow,
    seller: { displayName: record.seller.displayName },
    photos: record.photos.map((photo) => ({ id: photo.id, url: photoUrl(urls, photo.storageKey) })),
    blockedReason: record.status === 'BLOCKED' ? record.blockedReason : null,
    isOwner: viewer === undefined ? null : viewer.id === record.sellerId,
    isLeading: viewer === undefined ? null : viewer.id === record.highestBidderId,
    myAlias: context.myAlias,
    myPayment: winnerPayment(record.payment, viewer),
  };
}

function winnerPayment(payment: AuctionDetailRecord['payment'], viewer: AuctionViewer): AuctionDetailView['myPayment'] {
  if (payment === null || viewer?.id !== payment.buyerId) {
    return null;
  }
  const { id, status, dueAt, amount } = payment;
  return { id, status, dueAt, amount };
}

export function toOwnAuction(record: OwnAuctionRecord, urls: PhotoUrls): OwnAuctionView {
  const { status, payment } = record;
  return {
    ...toAuctionSummary(record, urls),
    status,
    payment: payment === null ? null : { status: payment.status, dueAt: payment.dueAt, paidAt: payment.paidAt },
  };
}

export function toAdminAuction(record: AdminAuctionRecord, urls: PhotoUrls): AdminAuctionView {
  return {
    ...toAuctionSummary(record, urls),
    status: record.status,
    ringNumber: record.pigeon.ringNumber,
    createdAt: record.createdAt,
    blockedReason: record.blockedReason,
    seller: { id: record.seller.id, displayName: record.seller.displayName },
  };
}

export function toRevision(record: RevisionRecord): RevisionView {
  return {
    id: record.id,
    actor: { id: record.actor.id, displayName: record.actor.displayName, role: record.actor.role },
    changes: record.changes,
    createdAt: record.createdAt,
  };
}
