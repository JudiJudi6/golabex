export const MAX_BID_AMOUNT = 99_999_999;

export const MAX_BID_MULTIPLIER = 10;

export const BID_STEPS = [
  { below: 10_000, step: 500 },
  { below: 100_000, step: 1_000 },
  { below: 1_000_000, step: 5_000 },
] as const;

export const TOP_BID_STEP = 10_000;

export const ANTI_SNIPING_WINDOW_MS = 120_000;

export const ANTI_SNIPING_EXTENSION_MS = 120_000;

export type PriceState = { startingPrice: number; currentPrice: number; bidCount: number };

export function bidStep(currentPrice: number): number {
  return BID_STEPS.find((threshold) => currentPrice < threshold.below)?.step ?? TOP_BID_STEP;
}

export function minNextBid(auction: PriceState): number | null {
  const next = auction.bidCount === 0 ? auction.startingPrice : auction.currentPrice + bidStep(auction.currentPrice);
  return next > MAX_BID_AMOUNT ? null : next;
}

export function maxAllowedBid(currentPrice: number): number {
  return Math.min(currentPrice * MAX_BID_MULTIPLIER, MAX_BID_AMOUNT);
}

export function extendedEnd(endsAt: Date, now: Date): Date {
  return endsAt.getTime() - now.getTime() < ANTI_SNIPING_WINDOW_MS ? new Date(now.getTime() + ANTI_SNIPING_EXTENSION_MS) : endsAt;
}
