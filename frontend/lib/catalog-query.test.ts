import { activeFilterCount, catalogParams, parseCatalogFilters, withoutFilters } from './catalog-query';
import { listQuery } from './list-query';

const parse = (query: string) => parseCatalogFilters(new URLSearchParams(query));

describe('catalog filters in the address', () => {
  it('defaults to live auctions ending soon and keeps the defaults out of the address', () => {
    const filters = parse('');
    expect(filters).toMatchObject({ status: 'ACTIVE', sort: 'ENDING_SOON', q: '', breed: null, page: 1 });
    expect(listQuery(catalogParams(filters))).toBe('');
  });

  it('reads typed filters and writes them back in API units', () => {
    const filters = parse('status=ENDED&sort=PRICE_ASC&q=blue&breed=KING&sex=FEMALE&minHatchYear=2020&maxHatchYear=2024&minPrice=10000&maxPrice=50050&page=2');
    expect(filters).toEqual({
      status: 'ENDED',
      sort: 'PRICE_ASC',
      q: 'blue',
      breed: 'KING',
      sex: 'FEMALE',
      minHatchYear: 2020,
      maxHatchYear: 2024,
      minPrice: 10000,
      maxPrice: 50050,
      page: 2,
    });
    expect(listQuery(catalogParams(filters))).toBe(
      '?status=ENDED&sort=PRICE_ASC&q=blue&breed=KING&sex=FEMALE&minHatchYear=2020&maxHatchYear=2024&minPrice=10000&maxPrice=50050&page=2',
    );
    expect(activeFilterCount(filters)).toBe(7);
  });

  it('drops values the API would reject instead of sending them', () => {
    const filters = parse("status=DRAFT&sort=title;drop&breed=EAGLE&sex=X&minHatchYear=1989&maxHatchYear=20240&minPrice=-1&maxPrice=1e3&q=a%0Ab");
    expect(filters).toMatchObject({
      status: 'ACTIVE',
      sort: 'ENDING_SOON',
      breed: null,
      sex: null,
      minHatchYear: null,
      maxHatchYear: null,
      minPrice: null,
      maxPrice: null,
      q: '',
    });
  });

  it('clears filters but keeps the status tab and sort order', () => {
    const cleared = withoutFilters(parse('status=ENDED&sort=NEWEST&q=x&breed=KING&page=3'));
    expect(listQuery(catalogParams(cleared))).toBe('?status=ENDED&sort=NEWEST');
    expect(activeFilterCount(cleared)).toBe(0);
  });
});
