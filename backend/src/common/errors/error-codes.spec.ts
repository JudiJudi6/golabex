import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ErrorCode } from './error-codes.js';

const REST_API_DOC = join(__dirname, '../../../../docs/06-rest-api.md');

function documentedCodes(): Map<string, number> {
  const rows = readFileSync(REST_API_DOC, 'utf8').matchAll(/^\| <a id="([A-Z_]+)"><\/a>`\1` \| (\d{3}) \|/gm);
  return new Map([...rows].map((row) => [row[1] as string, Number(row[2])]));
}

describe('ErrorCode registry', () => {
  it('VX09 matches the closed table in docs/06-rest-api.md in both directions', () => {
    const fromCode = new Map(Object.entries(ErrorCode).map(([code, entry]) => [code, entry.status]));
    expect(fromCode).toEqual(documentedCodes());
  });
});
