const FALLBACK = '/';

export function safeNextPath(candidate: string | null | undefined): string {
  if (candidate === null || candidate === undefined) {
    return FALLBACK;
  }
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) {
    return FALLBACK;
  }
  if ([...candidate].some((character) => character < ' ' || character === '\\')) {
    return FALLBACK;
  }
  return candidate;
}

export function loginPathFor(currentPath: string): string {
  return `/login?next=${encodeURIComponent(safeNextPath(currentPath))}`;
}
