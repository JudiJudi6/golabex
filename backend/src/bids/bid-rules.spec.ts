import { extendedEnd, MAX_BID_AMOUNT, maxAllowedBid, minNextBid } from './bid-rules.js';

describe('minNextBid', () => {
  it('V22 requires at least the starting price for the first bid', () => {
    expect(minNextBid({ startingPrice: 5_000, currentPrice: 5_000, bidCount: 0 })).toBe(5_000);
  });

  it.each([
    [200, 700],
    [9_999, 10_499],
    [10_000, 11_000],
    [99_999, 100_999],
    [100_000, 105_000],
    [999_999, 1_004_999],
    [1_000_000, 1_010_000],
  ])('V22 adds the D8 step to a current price of %i grosz', (currentPrice, next) => {
    expect(minNextBid({ startingPrice: 200, currentPrice, bidCount: 1 })).toBe(next);
  });

  it('V22 reports no further bid once the step would pass the maximum amount', () => {
    expect(minNextBid({ startingPrice: 200, currentPrice: MAX_BID_AMOUNT - 10_000, bidCount: 3 })).toBe(MAX_BID_AMOUNT);
    expect(minNextBid({ startingPrice: 200, currentPrice: MAX_BID_AMOUNT - 9_999, bidCount: 3 })).toBeNull();
  });
});

describe('maxAllowedBid', () => {
  it.each([
    [200, 2_000],
    [9_999_999, 99_999_990],
    [10_000_000, MAX_BID_AMOUNT],
    [MAX_BID_AMOUNT, MAX_BID_AMOUNT],
  ])('VE05 caps a bid on a current price of %i grosz at %i', (currentPrice, max) => {
    expect(maxAllowedBid(currentPrice)).toBe(max);
  });

  it.each([200, 9_999, 99_999, 999_999, 1_000_000, 50_000_000])('V22 leaves room for the minimum bid at %i grosz', (currentPrice) => {
    const next = minNextBid({ startingPrice: 200, currentPrice, bidCount: 1 });
    expect(next).not.toBeNull();
    expect(maxAllowedBid(currentPrice)).toBeGreaterThanOrEqual(next ?? 0);
  });
});

describe('extendedEnd', () => {
  const now = new Date('2026-12-25T18:00:00.000Z');
  const after = (ms: number) => new Date(now.getTime() + ms);

  it.each([1, 60_000, 119_999])('V23 moves an end %i ms away to two minutes from now', (left) => {
    expect(extendedEnd(after(left), now)).toEqual(after(120_000));
  });

  it.each([120_000, 120_001, 3_600_000])('V23 keeps an end %i ms away', (left) => {
    expect(extendedEnd(after(left), now)).toEqual(after(left));
  });
});
