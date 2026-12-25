import { AuctionStatus } from '../generated/prisma/client.js';
import { type AuctionViewer, canViewAuction, visibleStatus } from './can-view-auction.js';

const SELLER_ID = '11111111-1111-4111-8111-111111111111';

const viewers: Record<string, AuctionViewer> = {
  guest: undefined,
  other: { id: '22222222-2222-4222-8222-222222222222', role: 'BUYER', mfa: false },
  owner: { id: SELLER_ID, role: 'BREEDER', mfa: false },
  adminWithMfa: { id: '33333333-3333-4333-8333-333333333333', role: 'ADMIN', mfa: true },
  adminWithoutMfa: { id: '33333333-3333-4333-8333-333333333333', role: 'ADMIN', mfa: false },
};

const expected: Record<AuctionStatus, Record<keyof typeof viewers, boolean>> = {
  DRAFT: { guest: false, other: false, owner: true, adminWithMfa: false, adminWithoutMfa: false },
  ACTIVE: { guest: true, other: true, owner: true, adminWithMfa: true, adminWithoutMfa: true },
  AWAITING_PAYMENT: { guest: true, other: true, owner: true, adminWithMfa: true, adminWithoutMfa: true },
  PAID: { guest: true, other: true, owner: true, adminWithMfa: true, adminWithoutMfa: true },
  UNPAID: { guest: true, other: true, owner: true, adminWithMfa: true, adminWithoutMfa: true },
  ENDED_NO_BIDS: { guest: true, other: true, owner: true, adminWithMfa: true, adminWithoutMfa: true },
  CANCELLED: { guest: false, other: false, owner: true, adminWithMfa: true, adminWithoutMfa: false },
  BLOCKED: { guest: false, other: false, owner: true, adminWithMfa: true, adminWithoutMfa: false },
};

describe('canViewAuction', () => {
  it('VE13 covers every auction status', () => {
    expect(Object.keys(expected).sort()).toEqual(Object.values(AuctionStatus).sort());
  });

  const cases = Object.entries(expected).flatMap(([status, row]) =>
    Object.entries(row).map(([viewer, visible]) => [status as AuctionStatus, viewer, visible] as const),
  );

  it.each(cases)('VE13 %s seen by %s: %s', (status, viewer, visible) => {
    expect(canViewAuction({ status, sellerId: SELLER_ID }, viewers[viewer])).toBe(visible);
  });
});

describe('visibleStatus', () => {
  const WINNER_ID = '44444444-4444-4444-8444-444444444444';
  const winner: AuctionViewer = { id: WINNER_ID, role: 'BUYER', mfa: false };
  const seenBy = (status: AuctionStatus, viewer: AuctionViewer, highestBidderId: string | null = WINNER_ID) =>
    visibleStatus({ status, sellerId: SELLER_ID, highestBidderId }, viewer);

  it.each(['AWAITING_PAYMENT', 'PAID', 'UNPAID'] as const)('VX08 %s is ENDED for everyone without a part in the payment', (status) => {
    expect([viewers['guest'], viewers['other'], viewers['adminWithoutMfa']].map((viewer) => seenBy(status, viewer))).toEqual(['ENDED', 'ENDED', 'ENDED']);
    expect([viewers['owner'], winner, viewers['adminWithMfa']].map((viewer) => seenBy(status, viewer))).toEqual([status, status, status]);
  });

  it.each(['DRAFT', 'ACTIVE', 'ENDED_NO_BIDS', 'CANCELLED', 'BLOCKED'] as const)('VX08 %s is never rewritten', (status) => {
    expect(seenBy(status, viewers['guest'], null)).toBe(status);
  });
});
