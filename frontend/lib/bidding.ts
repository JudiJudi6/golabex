import type { ApiFailure } from './api-client';
import { ENDING_SOON_MS } from './auction-time';
import type { AuctionDetail, VisibleStatus } from './auctions';
import { formatPln } from './money';
import type { SessionStatus } from './session-state';

export type Bid = { bidderAlias: string; amount: number; createdAt: string };

export type BidPlacedEvent = Bid & {
  auctionId: string;
  bidCount: number;
  endsAt: string;
  minNextBid: number | null;
  serverNow: string;
};

export type PlacedBid = {
  bid: { id: string; amount: number; createdAt: string };
  auction: { currentPrice: number; bidCount: number; endsAt: string; minNextBid: number | null };
  myAlias: string;
  serverNow: string;
};

export type OwnBid = {
  auctionId: string;
  auctionTitle: string;
  amount: number;
  createdAt: string;
  isLeading: boolean;
  auctionStatus: VisibleStatus;
};

export const HISTORY_PREVIEW = 5;
export const CLOSING_GRACE_MS = 30_000;

export function withBidEvent(auction: AuctionDetail, event: BidPlacedEvent): AuctionDetail {
  if (event.auctionId !== auction.id || event.bidCount <= auction.bidCount) {
    return auction;
  }
  return {
    ...auction,
    currentPrice: event.amount,
    bidCount: event.bidCount,
    endsAt: event.endsAt,
    minNextBid: event.minNextBid,
    isLeading: auction.isLeading === null ? null : event.bidderAlias === auction.myAlias,
  };
}

export function withPlacedBid(auction: AuctionDetail, placed: PlacedBid): AuctionDetail {
  if (placed.auction.bidCount < auction.bidCount) {
    return { ...auction, myAlias: placed.myAlias };
  }
  return { ...auction, ...placed.auction, myAlias: placed.myAlias, isLeading: true };
}

export function newestAuction(previous: AuctionDetail | null, next: AuctionDetail): AuctionDetail {
  if (previous === null || previous.id !== next.id || next.bidCount >= previous.bidCount) {
    return next;
  }
  const { currentPrice, bidCount, endsAt, minNextBid, isLeading, myAlias } = previous;
  return { ...next, currentPrice, bidCount, endsAt, minNextBid, isLeading, myAlias };
}

export function mergeBids(bids: readonly Bid[], added: readonly Bid[]): Bid[] {
  const byAmount = new Map([...bids, ...added].map((bid) => [bid.amount, bid]));
  return [...byAmount.values()].sort((left, right) => right.amount - left.amount).slice(0, HISTORY_PREVIEW);
}

export type AuctionPhase = 'live' | 'ending' | 'closing' | 'over';

export function auctionPhase(auction: Pick<AuctionDetail, 'status' | 'endsAt'>, nowMs: number): AuctionPhase {
  if (auction.status !== 'ACTIVE' || auction.endsAt === null) {
    return 'over';
  }
  const left = Date.parse(auction.endsAt) - nowMs;
  if (left <= -CLOSING_GRACE_MS) {
    return 'over';
  }
  if (left <= 0) {
    return 'closing';
  }
  return left < ENDING_SOON_MS ? 'ending' : 'live';
}

export type BidAccess = 'none' | 'guest' | 'admin' | 'leading' | 'maximum' | 'open';

export function bidAccess(auction: AuctionDetail, phase: AuctionPhase, status: SessionStatus, isAdmin: boolean): BidAccess {
  if (auction.isOwner === true || status === 'loading' || status === 'unavailable' || (phase !== 'live' && phase !== 'ending')) {
    return 'none';
  }
  if (status === 'guest') {
    return 'guest';
  }
  if (isAdmin) {
    return 'admin';
  }
  if (auction.isLeading === true) {
    return 'leading';
  }
  return auction.minNextBid === null ? 'maximum' : 'open';
}

export function needsConfirmation(amount: number, minNextBid: number): boolean {
  return amount > minNextBid * 2;
}

export type BidFailurePlan = { next: 'stay' | 'reload' | 'verify' | 'login'; text: string };

export const UNCONFIRMED_BID = "We couldn't confirm your bid. Check the bid history before trying again.";

export function bidFailurePlan(failure: ApiFailure): BidFailurePlan {
  switch (failure.code) {
    case 'BID_TOO_LOW':
      return { next: 'reload', text: 'Someone bid first. Your bid was not placed.' };
    case 'BID_TOO_HIGH': {
      const maxBid = failure.details['maxBid'];
      return { next: 'reload', text: typeof maxBid === 'number' ? `The highest bid allowed now is ${formatPln(maxBid)}.` : failure.message };
    }
    case 'ALREADY_LEADING':
    case 'AUCTION_ENDED':
    case 'AUCTION_NOT_ACTIVE':
    case 'OWN_AUCTION':
    case 'NOT_FOUND':
      return { next: 'reload', text: failure.message };
    case 'TOO_MANY_REQUESTS': {
      const wait = failure.retryAfterSeconds === null ? 'a moment' : `about ${failure.retryAfterSeconds} s`;
      return { next: 'stay', text: `Too many bids. Wait ${wait} and try again.` };
    }
    case 'SERVICE_BUSY':
      return { next: 'stay', text: 'The service is busy. Your bid was not placed. Try again in a few seconds.' };
    case 'UNAUTHENTICATED':
      return { next: 'login', text: failure.message };
    case 'INTERNAL_ERROR':
      return { next: 'verify', text: UNCONFIRMED_BID };
    default:
      return { next: 'stay', text: failure.message };
  }
}

export type OwnBidResult = { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' };

export function ownBidResult(bid: Pick<OwnBid, 'auctionStatus' | 'isLeading'>): OwnBidResult {
  switch (bid.auctionStatus) {
    case 'ACTIVE':
      return bid.isLeading ? { label: 'Leading', tone: 'success' } : { label: 'Outbid', tone: 'warning' };
    case 'AWAITING_PAYMENT':
    case 'PAID':
      return bid.isLeading ? { label: 'Won', tone: 'success' } : { label: 'Ended', tone: 'neutral' };
    case 'BLOCKED':
    case 'CANCELLED':
      return { label: 'No longer available', tone: 'danger' };
    default:
      return { label: 'Ended', tone: 'neutral' };
  }
}

export function isAuctionVisible(status: VisibleStatus): boolean {
  return status !== 'BLOCKED' && status !== 'CANCELLED' && status !== 'DRAFT';
}
