import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeToMessage } from './error-messages';

describe('codeToMessage', () => {
  it('VX09 has a message for exactly the codes in docs/06-rest-api.md', () => {
    const documentation = readFileSync(join(__dirname, '../../docs/06-rest-api.md'), 'utf8');
    const documented = [...documentation.matchAll(/^\| <a id="([A-Z_]+)"><\/a>`\1` \|/gm)].map((match) => match[1]);
    expect(Object.keys(codeToMessage).sort()).toEqual(documented.sort());
  });
});
