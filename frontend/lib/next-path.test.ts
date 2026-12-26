import { loginPathFor, safeNextPath } from './next-path';

describe('safeNextPath', () => {
  it.each([
    ['/auctions/42', '/auctions/42'],
    ['/account?tab=bids', '/account?tab=bids'],
  ])('P34 keeps the relative path %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([null, undefined, '', '//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', '/\tx', 'auctions', '//', '///evil.example', '/..//evil.example/', '/.//evil.example', '/a/..//evil.example', '/%2e%2e//evil.example', '/a/%2E./%2e//evil.example'])(
    'P34 replaces %p with the home page',
    (input) => {
      expect(safeNextPath(input)).toBe('/');
    },
  );

  it('builds an encoded login redirect', () => {
    expect(loginPathFor('/auctions/42?x=1')).toBe('/login?next=%2Fauctions%2F42%3Fx%3D1');
    expect(loginPathFor('//evil.example')).toBe('/login?next=%2F');
  });
});
