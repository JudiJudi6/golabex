import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { MAX_PAGE, PageQueryDto, pageWindow } from './pagination.js';

function errorsFor(query: Record<string, string>): string[] {
  return validateSync(plainToInstance(PageQueryDto, query)).map((error) => error.property);
}

describe('PageQueryDto', () => {
  it('V04 defaults to the first page', () => {
    expect(plainToInstance(PageQueryDto, {}).page).toBe(1);
  });

  it.each(['0', '-1', '1.5', 'abc', String(MAX_PAGE + 1)])('V04 rejects page=%s', (page) => {
    expect(errorsFor({ page })).toEqual(['page']);
  });

  it('maps a page to a fixed window of 20 rows', () => {
    expect(pageWindow(3)).toEqual({ skip: 40, take: 20 });
  });
});
