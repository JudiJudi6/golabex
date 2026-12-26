import { type AuctionDetailRecord, toAuctionDetail, toAuctionSummary } from './auctions.view.js';

const SELLER_ID = '11111111-1111-4111-8111-111111111111';
const BIDDER_ID = '22222222-2222-4222-8222-222222222222';
const SERVER_NOW = new Date('2026-12-24T12:00:00.000Z');

const record: AuctionDetailRecord = {
  id: '44444444-4444-4444-8444-444444444444',
  title: 'Racing homer from a proven line',
  currentPrice: 12_000,
  bidCount: 2,
  endsAt: new Date('2026-12-25T12:00:00.000Z'),
  status: 'ACTIVE',
  sellerId: SELLER_ID,
  blockedReason: null,
  highestBidderId: BIDDER_ID,
  description: 'Healthy, ringed, vaccinated.',
  startingPrice: 5_000,
  durationHours: 72,
  pigeon: { ringNumber: 'PL-0001-24-123', breed: 'RACING_HOMER', sex: 'MALE', hatchYear: 2024 },
  seller: { displayName: 'Seller' },
  photos: [
    { id: '55555555-5555-4555-8555-555555555555', storageKey: 'auctions/a/1.webp' },
    { id: '66666666-6666-4666-8666-666666666666', storageKey: 'auctions/a/2.webp' },
  ],
  payment: null,
};

const urls = new Map<string, string | null>([
  ['auctions/a/1.webp', 'https://storage.example/signed/1'],
  ['auctions/a/2.webp', null],
]);

describe('auction views', () => {
  it('V05 summary exposes exactly the documented auctionSummary fields', () => {
    const summary = toAuctionSummary(record, urls);
    expect(Object.keys(summary).sort()).toEqual(
      ['id', 'title', 'breed', 'sex', 'hatchYear', 'currentPrice', 'bidCount', 'endsAt', 'status', 'coverPhotoUrl'].sort(),
    );
    expect(summary.coverPhotoUrl).toBe('https://storage.example/signed/1');
  });

  it('V05 detail exposes the documented fields and never the seller id, bidder id or storage keys', () => {
    const detail = toAuctionDetail(record, { viewer: undefined, urls, myAlias: null, serverNow: SERVER_NOW });
    expect(Object.keys(detail).sort()).toEqual(
      [
        'id', 'title', 'breed', 'sex', 'hatchYear', 'currentPrice', 'bidCount', 'endsAt', 'status', 'coverPhotoUrl',
        'description', 'ringNumber', 'startingPrice', 'minNextBid', 'durationHours', 'serverNow', 'seller', 'photos',
        'blockedReason', 'isOwner', 'isLeading', 'myAlias', 'myPayment',
      ].sort(),
    );
    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain(SELLER_ID);
    expect(serialized).not.toContain(BIDDER_ID);
    expect(serialized).not.toContain('auctions/a/');
    expect(detail.photos).toEqual([
      { id: '55555555-5555-4555-8555-555555555555', url: 'https://storage.example/signed/1' },
      { id: '66666666-6666-4666-8666-666666666666', url: null },
    ]);
  });

  it('VX18 leaves isOwner and isLeading empty for a guest and fills them for a session', () => {
    const guest = toAuctionDetail(record, { viewer: undefined, urls, myAlias: null, serverNow: SERVER_NOW });
    expect([guest.isOwner, guest.isLeading]).toEqual([null, null]);
    const leader = toAuctionDetail(record, { viewer: { id: BIDDER_ID, role: 'BUYER', mfa: false }, urls, myAlias: null, serverNow: SERVER_NOW });
    expect([leader.isOwner, leader.isLeading]).toEqual([false, true]);
    const owner = toAuctionDetail(record, { viewer: { id: SELLER_ID, role: 'BREEDER', mfa: false }, urls, myAlias: null, serverNow: SERVER_NOW });
    expect([owner.isOwner, owner.isLeading]).toEqual([true, false]);
  });

  it('VX08 gives the payment only to its buyer and never the buyer id', () => {
    const dueAt = new Date('2026-12-28T12:00:00.000Z');
    const sold = { ...record, payment: { id: 'payment-1', buyerId: BIDDER_ID, status: 'PENDING' as const, dueAt, amount: 12_000 } };
    const paymentFor = (viewer: Parameters<typeof toAuctionDetail>[1]['viewer']) =>
      toAuctionDetail(sold, { viewer, urls, myAlias: null, serverNow: SERVER_NOW }).myPayment;
    expect(paymentFor({ id: BIDDER_ID, role: 'BUYER', mfa: false })).toEqual({ id: 'payment-1', status: 'PENDING', dueAt, amount: 12_000 });
    expect(paymentFor(undefined)).toBeNull();
    expect(paymentFor({ id: SELLER_ID, role: 'BREEDER', mfa: false })).toBeNull();
    expect(paymentFor({ id: '33333333-3333-4333-8333-333333333333', role: 'ADMIN', mfa: true })).toBeNull();
  });

  it('V22 computes minNextBid on the server from the D8 steps', () => {
    expect(toAuctionDetail(record, { viewer: undefined, urls, myAlias: null, serverNow: SERVER_NOW }).minNextBid).toBe(13_000);
  });
});
