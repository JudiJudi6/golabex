import { formatBidTime, formatDateTime, formatTimestamp, formatWait } from './format';
import { listQuery, pageCount, parsePage, pickAllowed, searchTerm } from './list-query';

describe('formatDateTime', () => {
  it('shows day, short month, year, time and the time zone label', () => {
    expect(formatDateTime('2026-12-24T14:05:00.000Z', 'UTC')).toBe('24 Dec 2026, 14:05 UTC');
  });

  it('converts to the requested zone instead of showing UTC time', () => {
    expect(formatDateTime('2026-12-24T23:30:00.000Z', 'Europe/Warsaw')).toBe('25 Dec 2026, 00:30 CET');
  });
});

describe('formatTimestamp', () => {
  it('adds seconds, because log entries arrive close together', () => {
    expect(formatTimestamp('2026-12-24T14:05:09.000Z', 'UTC')).toBe('24 Dec 2026, 14:05:09 UTC');
  });
});

describe('formatWait', () => {
  it('uses the unit a person can plan with', () => {
    expect(formatWait(45)).toBe('about 45 s');
    expect(formatWait(121)).toBe('about 3 min');
    expect(formatWait(7200)).toBe('about 120 min');
    expect(formatWait(86_000)).toBe('about 24 h');
  });
});

describe('formatBidTime', () => {
  it('shows only the clock for a bid placed today and adds the day for an older one', () => {
    const now = Date.parse('2026-12-24T23:30:00.000Z');
    expect(formatBidTime('2026-12-24T14:05:09.000Z', now, 'UTC')).toBe('14:05:09');
    expect(formatBidTime('2026-12-24T14:05:09.000Z', now, 'Europe/Warsaw')).toBe('24 Dec, 15:05:09');
  });
});

describe('list query', () => {
  it('accepts page numbers 1-1000 and falls back to 1 for anything else', () => {
    expect(parsePage('3')).toBe(3);
    expect(parsePage('1000')).toBe(1000);
    expect(parsePage('5000')).toBe(1000);
    for (const value of [null, '', '0', '-1', '01', '2.5', '1e3', 'abc']) {
      expect(parsePage(value)).toBe(1);
    }
  });

  it('keeps only allowed filter values', () => {
    expect(pickAllowed('BUYER', ['BUYER', 'BREEDER'] as const)).toBe('BUYER');
    expect(pickAllowed('ROOT', ['BUYER', 'BREEDER'] as const)).toBeNull();
    expect(pickAllowed(null, ['BUYER'] as const)).toBeNull();
  });

  it('counts at least one page', () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(20, 20)).toBe(1);
    expect(pageCount(21, 20)).toBe(2);
  });

  it('builds a query without empty values and without the default page', () => {
    expect(listQuery({ q: 'anna smith', role: null, status: '', page: 1 })).toBe('?q=anna+smith');
    expect(listQuery({ status: 'PENDING', page: 2 })).toBe('?status=PENDING&page=2');
    expect(listQuery({ q: '', page: 1 })).toBe('');
  });

  it('drops a search term with control characters and trims it to 100 characters', () => {
    expect(searchTerm('  anna  ')).toBe('anna');
    expect(searchTerm('a\nb')).toBe('');
    expect(searchTerm('x'.repeat(150))).toHaveLength(100);
    expect(searchTerm(null)).toBe('');
  });
});
