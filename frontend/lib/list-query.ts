export const PAGE_SIZE = 20;
const MAX_PAGE = 1000;

export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };

export function parsePage(value: string | null): number {
  if (value === null || !/^[1-9][0-9]{0,3}$/.test(value)) {
    return 1;
  }
  return Math.min(Number(value), MAX_PAGE);
}

export function pickAllowed<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return allowed.find((candidate) => candidate === value) ?? null;
}

export const SEARCH_MAX_LENGTH = 100;

export function searchTerm(value: string | null): string {
  if (value === null || [...value].some((character) => character < ' ' || character === '\u007f')) {
    return '';
  }
  return value.trim().slice(0, SEARCH_MAX_LENGTH);
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function correctedPage<T>(data: Page<T> | null, page: number): number | null {
  if (data === null || data.items.length > 0) {
    return null;
  }
  const last = pageCount(data.total, data.pageSize);
  return page > last ? last : null;
}

export function listQuery(params: Readonly<Record<string, string | number | null | undefined>>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '' || (name === 'page' && value === 1)) {
      continue;
    }
    query.set(name, String(value));
  }
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}
