import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listQuery } from './list-query';
import { NO_EVENT_FILTERS, readEventFilters, SECURITY_EVENT_TYPES, toInstant, toLocalInput } from './security-events';

const USER = '0b9f3c1e-5d0a-4c57-9f5e-2f6d1f0a7b11';
const read = (query: string) => {
  const params = new URLSearchParams(query);
  return readEventFilters((name) => params.get(name));
};

describe('security event filters', () => {
  it('offers exactly the event types the API accepts', () => {
    const source = readFileSync(join(__dirname, '../../backend/src/security-events/security-events.service.ts'), 'utf8');
    const list = /SECURITY_EVENT_TYPES = \[([^\]]+)\]/.exec(source)?.[1] ?? '';
    expect([...SECURITY_EVENT_TYPES]).toEqual([...list.matchAll(/'([A-Z_]+)'/g)].map((match) => match[1]));
  });

  it('opens the link from the alert email', () => {
    expect(read('severity=HIGH&type=REFRESH_TOKEN_REUSE')).toEqual({
      ...NO_EVENT_FILTERS,
      severity: 'HIGH',
      type: 'REFRESH_TOKEN_REUSE',
    });
  });

  it('ignores values the API would reject', () => {
    expect(read('type=NOPE&severity=LOW&userId=1&from=yesterday&to=0202-01-01T00:00&page=0')).toEqual(NO_EVENT_FILTERS);
    expect(read(`userId=${USER}'--`).userId).toBeNull();
    expect(read(`userId=${USER}`).userId).toBe(USER);
  });

  it('keeps an instant through the address and the local time field', () => {
    const from = toInstant('2026-12-25T14:05');
    expect(from).toBe(new Date(2026, 11, 25, 14, 5).toISOString());
    expect(toLocalInput(from)).toBe('2026-12-25T14:05');
    expect(read(listQuery({ from }).slice(1)).from).toBe(from);
    expect(toInstant('2026-13-40T10:00')).toBeNull();
    expect(toLocalInput(null)).toBe('');
  });
});
