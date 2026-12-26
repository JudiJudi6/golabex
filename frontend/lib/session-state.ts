import { ApiFailure } from './api-client';

export type SessionStatus = 'loading' | 'guest' | 'user' | 'unavailable';

export function isSignedOut(error: unknown): boolean {
  return error instanceof ApiFailure && error.code === 'UNAUTHENTICATED';
}

export function statusAfterFailedCheck(current: SessionStatus, error: unknown): SessionStatus {
  if (isSignedOut(error)) {
    return 'guest';
  }
  return current === 'loading' ? 'unavailable' : current;
}

export function isOtherAccount(shownId: string | null, currentId: string): boolean {
  return shownId !== null && shownId !== currentId;
}
