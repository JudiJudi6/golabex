const FALLBACK = '/';
const PLACEHOLDER_ORIGIN = 'https://golabex.invalid';

export function safeNextPath(candidate: string | null | undefined): string {
  if (candidate === null || candidate === undefined) {
    return FALLBACK;
  }
  if (!candidate.startsWith('/')) {
    return FALLBACK;
  }
  if ([...candidate].some((character) => character < ' ' || character === '\\')) {
    return FALLBACK;
  }
  const target = parsed(candidate);
  if (target?.origin !== PLACEHOLDER_ORIGIN || target.pathname.startsWith('//')) {
    return FALLBACK;
  }
  return `${target.pathname}${target.search}${target.hash}`;
}

function parsed(path: string): URL | null {
  try {
    return new URL(path, PLACEHOLDER_ORIGIN);
  } catch {
    return null;
  }
}

export function loginPathFor(currentPath: string): string {
  return `/login?next=${encodeURIComponent(safeNextPath(currentPath))}`;
}
