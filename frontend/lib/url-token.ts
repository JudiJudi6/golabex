const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function parseHashToken(hash: string): string | null {
  const token = new URLSearchParams(hash.slice(1)).get('token');
  return token !== null && TOKEN_PATTERN.test(token) ? token : null;
}

export function takeTokenFromHash(): string | null {
  const token = parseHashToken(window.location.hash);
  if (window.location.hash !== '') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return token;
}
