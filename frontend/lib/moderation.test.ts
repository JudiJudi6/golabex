import { blockEffects, moderationChoice } from './moderation';

const NOW = Date.parse('2026-12-25T12:00:00.000Z');
const FUTURE = '2026-12-25T13:00:00.000Z';
const PAST = '2026-12-25T11:00:00.000Z';

describe('moderationChoice', () => {
  it('offers a block for every status the public has seen', () => {
    for (const status of ['ACTIVE', 'AWAITING_PAYMENT', 'PAID', 'UNPAID', 'ENDED_NO_BIDS'] as const) {
      expect(moderationChoice({ status, endsAt: PAST }, NOW)).toBe('block');
    }
  });

  it('offers nothing for drafts and cancelled auctions', () => {
    expect(moderationChoice({ status: 'DRAFT', endsAt: null }, NOW)).toBe('none');
    expect(moderationChoice({ status: 'CANCELLED', endsAt: FUTURE }, NOW)).toBe('none');
  });

  it('offers an unblock only before the end', () => {
    expect(moderationChoice({ status: 'BLOCKED', endsAt: FUTURE }, NOW)).toBe('unblock');
    expect(moderationChoice({ status: 'BLOCKED', endsAt: PAST }, NOW)).toBe('ended');
    expect(moderationChoice({ status: 'BLOCKED', endsAt: null }, NOW)).toBe('ended');
  });
});

describe('blockEffects', () => {
  it('names the effect on bids, on an open payment and on a settled one', () => {
    expect(blockEffects('ACTIVE')).toContain('Bidding stops.');
    expect(blockEffects('AWAITING_PAYMENT')).toContain('The winner can no longer pay');
    expect(blockEffects('PAID')).toContain('refund has to be made in Stripe');
    expect(blockEffects('UNPAID')).not.toMatch(/Bidding|winner|refund/);
  });

  it('warns that only a live auction can be unblocked', () => {
    expect(blockEffects('ACTIVE')).toMatch(/You can unblock it only until it ends\.$/);
    for (const status of ['AWAITING_PAYMENT', 'PAID', 'UNPAID', 'ENDED_NO_BIDS'] as const) {
      expect(blockEffects(status)).toMatch(/This can't be undone\.$/);
    }
  });
});
