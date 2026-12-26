import { ApiFailure } from './api-client';
import type { AuctionDetail } from './auctions';
import {
  auctionPhase,
  bidAccess,
  type Bid,
  bidFailurePlan,
  type BidPlacedEvent,
  mergeBids,
  needsConfirmation,
  newestAuction,
  ownBidResult,
  type PlacedBid,
  withBidEvent,
  withPlacedBid,
} from './bidding';
import type { SessionStatus } from './session-state';

const NOW = Date.parse('2026-12-25T12:00:00.000Z');
const at = (ms: number) => new Date(NOW + ms).toISOString();

const AUCTION: AuctionDetail = {
  id: 'a1',
  title: 'Blue cock',
  breed: 'KING',
  sex: 'MALE',
  hatchYear: 2024,
  currentPrice: 20_000,
  bidCount: 3,
  endsAt: at(60_000),
  status: 'ACTIVE',
  coverPhotoUrl: null,
  description: '',
  ringNumber: 'PL-0421-24-1',
  startingPrice: 10_000,
  minNextBid: 21_000,
  durationHours: 24,
  serverNow: at(0),
  seller: { displayName: 'Loft' },
  blockedReason: null,
  photos: [],
  isOwner: false,
  isLeading: true,
  myAlias: 'Bidder 1',
  myPayment: null,
};

const EVENT: BidPlacedEvent = {
  auctionId: 'a1',
  amount: 21_000,
  bidCount: 4,
  endsAt: at(180_000),
  minNextBid: 22_000,
  bidderAlias: 'Bidder 2',
  createdAt: at(0),
  serverNow: at(0),
};

const PLACED: PlacedBid = {
  bid: { id: 'b4', amount: 21_000, createdAt: at(0) },
  auction: { currentPrice: 21_000, bidCount: 4, endsAt: at(180_000), minNextBid: 22_000 },
  myAlias: 'Bidder 3',
  serverNow: at(0),
};

const failure = (code: ApiFailure['code'], details: Record<string, unknown> = {}) => new ApiFailure(409, code, null, [], details);

describe('live bid events', () => {
  it('moves the price, the end and the lead when somebody else bids', () => {
    expect(withBidEvent(AUCTION, EVENT)).toMatchObject({
      currentPrice: 21_000,
      bidCount: 4,
      minNextBid: 22_000,
      endsAt: at(180_000),
      isLeading: false,
    });
  });

  it('keeps the lead for the viewer in another tab and stays empty for a guest', () => {
    expect(withBidEvent({ ...AUCTION, isLeading: false }, { ...EVENT, bidderAlias: 'Bidder 1' }).isLeading).toBe(true);
    expect(withBidEvent({ ...AUCTION, isLeading: null, myAlias: null }, EVENT).isLeading).toBeNull();
  });

  it('ignores an event that is late, repeated or about another auction', () => {
    expect(withBidEvent(AUCTION, { ...EVENT, bidCount: 3 })).toBe(AUCTION);
    expect(withBidEvent(AUCTION, { ...EVENT, bidCount: 2 })).toBe(AUCTION);
    expect(withBidEvent(AUCTION, { ...EVENT, auctionId: 'a2' })).toBe(AUCTION);
  });

  it('marks the first own bid as leading even when its event came before the response', () => {
    const newcomer = { ...AUCTION, isLeading: false, myAlias: null };
    const afterEvent = withBidEvent(newcomer, { ...EVENT, bidderAlias: 'Bidder 3' });
    expect(afterEvent.isLeading).toBe(false);
    expect(withPlacedBid(afterEvent, PLACED)).toMatchObject({ isLeading: true, myAlias: 'Bidder 3', bidCount: 4 });
  });

  it('does not claim the lead when a higher bid arrived before the response', () => {
    const outbid = { ...AUCTION, isLeading: false, myAlias: null, bidCount: 5, currentPrice: 22_000 };
    expect(withPlacedBid(outbid, PLACED)).toMatchObject({ isLeading: false, myAlias: 'Bidder 3', currentPrice: 22_000 });
  });

  it('does not let an older REST answer turn the price back', () => {
    const live = withBidEvent(AUCTION, EVENT);
    expect(newestAuction(live, { ...AUCTION, title: 'Edited' })).toMatchObject({ title: 'Edited', currentPrice: 21_000, bidCount: 4 });
    expect(newestAuction(live, { ...AUCTION, id: 'a2' })).toMatchObject({ id: 'a2', currentPrice: 20_000 });
    expect(newestAuction(null, AUCTION)).toBe(AUCTION);
  });
});

describe('bid history', () => {
  it('orders by amount, drops repeats and keeps the five newest', () => {
    const bid = (amount: number): Bid => ({ amount, bidderAlias: 'Bidder 1', createdAt: at(0) });
    expect(mergeBids([5, 4, 3, 2].map(bid), [7, 5, 6].map(bid)).map((entry) => entry.amount)).toEqual([7, 6, 5, 4, 3]);
  });
});

describe('auction phase', () => {
  it('goes from live through ending and closing to over', () => {
    const phase = (left: number) => auctionPhase({ status: 'ACTIVE', endsAt: at(left) }, NOW);
    expect([phase(120_000), phase(119_999), phase(1), phase(0), phase(-29_999), phase(-30_000)]).toEqual([
      'live',
      'ending',
      'ending',
      'closing',
      'closing',
      'over',
    ]);
  });

  it('is over for every status other than active', () => {
    expect(auctionPhase({ status: 'CANCELLED', endsAt: at(60_000) }, NOW)).toBe('over');
    expect(auctionPhase({ status: 'DRAFT', endsAt: null }, NOW)).toBe('over');
  });
});

describe('who sees the bid form', () => {
  const access = (change: Partial<AuctionDetail>, status: SessionStatus = 'user', isAdmin = false) =>
    bidAccess({ ...AUCTION, isLeading: false, ...change }, 'live', status, isAdmin);

  it('opens the form only for a signed-in member who can raise the price', () => {
    expect(access({})).toBe('open');
    expect(access({ isLeading: true })).toBe('leading');
    expect(access({ minNextBid: null })).toBe('maximum');
    expect(access({ isOwner: true })).toBe('none');
    expect(access({}, 'user', true)).toBe('admin');
    expect(access({}, 'guest')).toBe('guest');
    expect(access({}, 'loading')).toBe('none');
    expect(access({}, 'unavailable')).toBe('none');
  });

  it('closes the form at local zero and after the end', () => {
    expect(bidAccess(AUCTION, 'closing', 'user', false)).toBe('none');
    expect(bidAccess(AUCTION, 'over', 'user', false)).toBe('none');
  });
});

describe('placing a bid', () => {
  it('asks for confirmation only above twice the minimum', () => {
    expect([needsConfirmation(42_000, 21_000), needsConfirmation(42_001, 21_000)]).toEqual([false, true]);
  });

  it('checks the auction after a lost answer instead of sending the bid again', () => {
    expect(bidFailurePlan(new ApiFailure(0, 'INTERNAL_ERROR', null)).next).toBe('verify');
    expect(bidFailurePlan(new ApiFailure(502, 'INTERNAL_ERROR', null)).next).toBe('verify');
  });

  it('reloads the auction after a rule rejection and sends an expired session to login', () => {
    for (const code of ['BID_TOO_LOW', 'BID_TOO_HIGH', 'ALREADY_LEADING', 'AUCTION_ENDED', 'AUCTION_NOT_ACTIVE', 'OWN_AUCTION', 'NOT_FOUND'] as const) {
      expect(bidFailurePlan(failure(code)).next).toBe('reload');
    }
    expect(bidFailurePlan(failure('UNAUTHENTICATED')).next).toBe('login');
  });

  it('names the limit and the waiting time from the response', () => {
    expect(bidFailurePlan(failure('BID_TOO_HIGH', { maxBid: 210_000 })).text).toBe('The highest bid allowed now is 2,100.00 PLN.');
    expect(bidFailurePlan(failure('TOO_MANY_REQUESTS', { retryAfterSeconds: 42 })).text).toBe('Too many bids. Wait about 42 s and try again.');
    expect(bidFailurePlan(failure('SERVICE_BUSY')).text).toContain('Your bid was not placed');
  });
});

describe('own bids', () => {
  it('describes each bid without revealing that a winner did not pay', () => {
    const label = (auctionStatus: AuctionDetail['status'], isLeading: boolean) => ownBidResult({ auctionStatus, isLeading }).label;
    expect([label('ACTIVE', true), label('ACTIVE', false)]).toEqual(['Leading', 'Outbid']);
    expect([label('PAID', true), label('ENDED', false), label('UNPAID', true)]).toEqual(['Won', 'Ended', 'Ended']);
    expect(label('BLOCKED', false)).toBe('No longer available');
  });
});
