import { correctedPage, type Page } from './list-query';

const answer = (count: number, total: number, page: number): Page<number> => ({
  items: Array.from({ length: count }, (_, index) => index),
  page,
  pageSize: 20,
  total,
});

describe('correctedPage', () => {
  it('sends a page past the end to the last page that exists', () => {
    expect(correctedPage(answer(0, 45, 99), 99)).toBe(3);
    expect(correctedPage(answer(0, 40, 3), 3)).toBe(2);
    expect(correctedPage(answer(0, 0, 2), 2)).toBe(1);
  });

  it('does not step back again while the answer for the old page is still shown', () => {
    expect(correctedPage(answer(0, 45, 99), 3)).toBeNull();
  });

  it('leaves loading, filled and empty first pages alone', () => {
    expect(correctedPage(null, 5)).toBeNull();
    expect(correctedPage(answer(5, 45, 3), 3)).toBeNull();
    expect(correctedPage(answer(0, 0, 1), 1)).toBeNull();
  });
});
