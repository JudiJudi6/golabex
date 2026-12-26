import { config } from '../proxy';
import { contentSecurityPolicy, photoOrigin } from './csp';

describe('photo origin for img-src', () => {
  it('keeps only the https origin of the Supabase URL', () => {
    expect(photoOrigin('https://abcd.supabase.co')).toBe('https://abcd.supabase.co');
    expect(photoOrigin('https://abcd.supabase.co/storage/v1?x=1')).toBe('https://abcd.supabase.co');
  });

  it('adds no origin for a missing, plain-http, credentialed or malformed URL', () => {
    for (const value of [undefined, '', 'http://abcd.supabase.co', 'https://user:pass@abcd.supabase.co', 'not a url', 'https://a.co;x', "https://a.co; script-src *"]) {
      expect(photoOrigin(value)).toBeNull();
    }
  });
});

describe('proxy matcher', () => {
  const covered = (path: string) => config.matcher.some((source) => new RegExp(`^${source}$`).test(path));

  it('VX06 covers every page, including paths that only start like a static file', () => {
    for (const path of ['/', '/login', '/admin/users', '/favicon.icox', '/faviconxico', '/_next/staticx', '/_next/image']) {
      expect({ path, covered: covered(path) }).toEqual({ path, covered: true });
    }
    for (const path of ['/favicon.ico', '/_next/static/chunks/main.js']) {
      expect({ path, covered: covered(path) }).toEqual({ path, covered: false });
    }
  });
});

describe('content security policy', () => {
  it('allows photos only from self, blob, data and the photo origin', () => {
    const policy = contentSecurityPolicy('n0nce', 'https://abcd.supabase.co');
    expect(policy).toContain("img-src 'self' blob: data: https://abcd.supabase.co;");
    expect(policy).toContain("script-src 'self' 'nonce-n0nce' 'strict-dynamic'");
    expect(policy).toContain("connect-src 'self'");
  });

  it('keeps the strict image policy without a photo origin', () => {
    expect(contentSecurityPolicy('n', null)).toContain("img-src 'self' blob: data:;");
  });
});
