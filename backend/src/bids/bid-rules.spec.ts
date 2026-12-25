import { MAX_BID_AMOUNT, minNextBid } from './auctions.constants.js';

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
