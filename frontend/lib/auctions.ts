import type { MyPayment, SalePayment } from './payments';

export const PIGEON_BREEDS = [
  'RACING_HOMER',
  'KING',
  'FANTAIL',
  'JACOBIN',
  'POMERANIAN_POUTER',
  'ENGLISH_CARRIER',
  'MODENA',
  'ROLLER',
  'TUMBLER',
  'FRILLBACK',
  'OTHER',
] as const;
export type PigeonBreed = (typeof PIGEON_BREEDS)[number];

export const PIGEON_SEXES = ['MALE', 'FEMALE', 'UNKNOWN'] as const;
export type PigeonSex = (typeof PIGEON_SEXES)[number];

export const AUCTION_STATUSES = [
  'DRAFT',
  'ACTIVE',
  'AWAITING_PAYMENT',
  'PAID',
  'UNPAID',
  'ENDED_NO_BIDS',
  'CANCELLED',
  'BLOCKED',
] as const;
export type AuctionStatus = (typeof AUCTION_STATUSES)[number];
export type VisibleStatus = AuctionStatus | 'ENDED';

export const CATALOG_STATUSES = ['ACTIVE', 'ENDED'] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];

export const CATALOG_SORTS = ['ENDING_SOON', 'NEWEST', 'PRICE_ASC', 'PRICE_DESC'] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

export const BREED_LABELS: Readonly<Record<PigeonBreed, string>> = {
  RACING_HOMER: 'Racing Homer',
  KING: 'King',
  FANTAIL: 'Fantail',
  JACOBIN: 'Jacobin',
  POMERANIAN_POUTER: 'Pomeranian Pouter',
  ENGLISH_CARRIER: 'English Carrier',
  MODENA: 'Modena',
  ROLLER: 'Roller',
  TUMBLER: 'Tumbler',
  FRILLBACK: 'Frillback',
  OTHER: 'Other',
};

export const SEX_LABELS: Readonly<Record<PigeonSex, string>> = {
  MALE: 'Male',
  FEMALE: 'Female',
  UNKNOWN: 'Unknown',
};

export const AUCTION_STATUS_LABELS: Readonly<Record<AuctionStatus, string>> = {
  DRAFT: 'Draft',
  ACTIVE: 'Live',
  AWAITING_PAYMENT: 'Awaiting payment',
  PAID: 'Paid',
  UNPAID: 'Unpaid',
  ENDED_NO_BIDS: 'Ended, no bids',
  CANCELLED: 'Cancelled',
  BLOCKED: 'Blocked',
};

export const SORT_LABELS: Readonly<Record<CatalogSort, string>> = {
  ENDING_SOON: 'Ending soon',
  NEWEST: 'Newest',
  PRICE_ASC: 'Price: low to high',
  PRICE_DESC: 'Price: high to low',
};

export const DURATION_PRESETS = [
  { hours: 24, label: '1 day' },
  { hours: 72, label: '3 days' },
  { hours: 168, label: '7 days' },
] as const;
export const DURATION_HOURS = { min: 1, max: 336 } as const;
export const PHOTO_LIMIT = 5;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MIN_HATCH_YEAR = 1990;

export type Photo = { id: string; url: string | null };

export type AuctionSummary = {
  id: string;
  title: string;
  breed: PigeonBreed;
  sex: PigeonSex;
  hatchYear: number;
  currentPrice: number;
  bidCount: number;
  endsAt: string | null;
  status: VisibleStatus;
  coverPhotoUrl: string | null;
};

export type AuctionDetail = AuctionSummary & {
  description: string;
  ringNumber: string;
  startingPrice: number;
  minNextBid: number | null;
  durationHours: number;
  serverNow: string;
  seller: { displayName: string };
  blockedReason: string | null;
  photos: Photo[];
  isOwner: boolean | null;
  isLeading: boolean | null;
  myAlias: string | null;
  myPayment: MyPayment | null;
};

export type OwnAuction = AuctionSummary & { status: AuctionStatus; payment: SalePayment | null };

export type AdminAuction = AuctionSummary & {
  status: AuctionStatus;
  ringNumber: string;
  createdAt: string;
  blockedReason: string | null;
  seller: { id: string; displayName: string };
};

export type Revision = {
  id: string;
  actor: { id: string; displayName: string; role: 'BUYER' | 'BREEDER' | 'ADMIN' };
  changes: unknown;
  createdAt: string;
};

export type StatusTone = 'accent' | 'neutral' | 'success' | 'warning' | 'danger';
export type DisplayStatus = { label: string; tone: StatusTone };

function hasEnded(endsAt: string | null, nowMs: number): boolean {
  return endsAt !== null && Date.parse(endsAt) <= nowMs;
}

export function displayStatus(auction: Pick<AuctionSummary, 'status' | 'endsAt'>, nowMs: number): DisplayStatus {
  switch (auction.status) {
    case 'DRAFT':
      return { label: 'Draft', tone: 'neutral' };
    case 'ACTIVE':
      return hasEnded(auction.endsAt, nowMs) ? { label: 'Ended', tone: 'neutral' } : { label: 'Live', tone: 'accent' };
    case 'ENDED_NO_BIDS':
      return { label: 'Ended, no bids', tone: 'neutral' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'neutral' };
    case 'BLOCKED':
      return { label: 'Blocked', tone: 'danger' };
    case 'AWAITING_PAYMENT':
      return { label: 'Awaiting payment', tone: 'warning' };
    case 'PAID':
      return { label: 'Paid', tone: 'success' };
    case 'UNPAID':
      return { label: 'Unpaid', tone: 'danger' };
    default:
      return { label: 'Ended', tone: 'neutral' };
  }
}

export type EditLock = 'HAS_BIDS' | 'ENDED' | 'NOT_EDITABLE';

export function editLock(auction: Pick<AuctionSummary, 'status' | 'endsAt' | 'bidCount'>, nowMs: number): EditLock | null {
  if (auction.status === 'DRAFT') {
    return null;
  }
  if (auction.status !== 'ACTIVE') {
    return 'NOT_EDITABLE';
  }
  if (auction.bidCount > 0) {
    return 'HAS_BIDS';
  }
  return hasEnded(auction.endsAt, nowMs) ? 'ENDED' : null;
}

export function lockReason(lock: EditLock, status: VisibleStatus): string {
  if (lock === 'HAS_BIDS') {
    return 'It has bids.';
  }
  if (lock === 'NOT_EDITABLE' && status === 'BLOCKED') {
    return "It's blocked.";
  }
  if (lock === 'NOT_EDITABLE' && status === 'CANCELLED') {
    return "It's cancelled.";
  }
  return 'It has ended.';
}
