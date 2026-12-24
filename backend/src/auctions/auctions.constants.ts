export const RING_NUMBER_PATTERN = /^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$/;

export const AUCTION_FIELD_LENGTHS = {
  title: { min: 5, max: 100 },
  description: { min: 0, max: 2000 },
} as const;

export const MIN_HATCH_YEAR = 1990;

export const HATCH_YEAR_FILTER = { min: MIN_HATCH_YEAR, max: 9999 } as const;

export const SEARCH_LENGTH = { min: 1, max: 100 } as const;

export const CATALOG_PAGE_SIZE = { default: 20, max: 50 } as const;

export const CATALOG_STATUSES = ['ACTIVE', 'ENDED'] as const;

export const CATALOG_SORTS = ['ENDING_SOON', 'NEWEST', 'PRICE_ASC', 'PRICE_DESC'] as const;

export const DURATION_HOURS = { min: 1, max: 336 } as const;

export const PHOTO_LIMIT = 5;

export const PHOTO_FIELD = 'photos';

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export const PHOTO_MAX_INPUT_PIXELS = 25_000_000;

export const PHOTO_MAX_DIMENSION = 2048;

export const PHOTO_WEBP_QUALITY = 82;

export const UPLOAD_CONCURRENCY = 2;

export const UPLOAD_LIMIT = { limit: 20, ttlMs: 3_600_000 } as const;

export const SIGNED_URL_TTL_SECONDS = 300;

export const SIGNED_URL_REUSE_MARGIN_MS = 60_000;

export const SIGNED_URL_CACHE_SIZE = 1000;

export const STORAGE_TIMEOUT_MS = { upload: 15_000, remove: 10_000, sign: 3_000 } as const;

export const MAX_BID_AMOUNT = 99_999_999;

export const STARTING_PRICE = { min: 200, max: MAX_BID_AMOUNT } as const;

export const BID_STEPS = [
  { below: 10_000, step: 500 },
  { below: 100_000, step: 1_000 },
  { below: 1_000_000, step: 5_000 },
] as const;

export const TOP_BID_STEP = 10_000;

export const SELLER_BLOCKED_REASON = 'Seller account blocked';

export type PriceState = { startingPrice: number; currentPrice: number; bidCount: number };

export function bidStep(currentPrice: number): number {
  return BID_STEPS.find((threshold) => currentPrice < threshold.below)?.step ?? TOP_BID_STEP;
}

export function minNextBid(auction: PriceState): number | null {
  const next = auction.bidCount === 0 ? auction.startingPrice : auction.currentPrice + bidStep(auction.currentPrice);
  return next > MAX_BID_AMOUNT ? null : next;
}
