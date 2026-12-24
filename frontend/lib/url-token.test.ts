import { parseHashToken } from './url-token';

const valid = 'a4Fqq_zYWtpCJgwNxuwkCSLp8rHJhch3z2sU2JTwK5c';

describe('parseHashToken', () => {
  it('returns a well-formed token from the hash', () => {
    expect(parseHashToken(`#token=${valid}`)).toBe(valid);
  });

  it.each([
    ['missing hash', ''],
    ['no token key', '#other=1'],
    ['truncated token', `#token=${valid.slice(0, 41)}`],
    ['token with forbidden characters', `#token=${valid.slice(0, 42)}%2F`],
    ['too long token', `#token=${valid}x`],
  ])('VX13 rejects %s', (_name, hash) => {
    expect(parseHashToken(hash)).toBeNull();
  });
});
