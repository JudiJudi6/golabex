export function photoOrigin(supabaseUrl: string | undefined): string | null {
  if (supabaseUrl === undefined || supabaseUrl === '') {
    return null;
  }
  try {
    const url = new URL(supabaseUrl);
    const plain = url.username === '' && url.password === '' && /^[a-z0-9.-]+$/.test(url.hostname);
    return url.protocol === 'https:' && plain ? url.origin : null;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy(nonce: string, photos: string | null): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    photos === null ? "img-src 'self' blob: data:" : `img-src 'self' blob: data: ${photos}`,
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join('; ');
}
