import type { CookieOptions, Response } from 'express';
import { ACCESS_COOKIE, ACCESS_TOKEN_TTL_SECONDS, REFRESH_COOKIE, REFRESH_COOKIE_PATH } from './auth.constants.js';
import type { IssuedSession } from './sessions.service.js';

const BASE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict' };

export function setSessionCookies(response: Response, session: IssuedSession): void {
  response.cookie(ACCESS_COOKIE, session.accessToken, { ...BASE, path: '/', maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000 });
  response.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...BASE,
    path: REFRESH_COOKIE_PATH,
    maxAge: Math.max(0, session.expiresAt.getTime() - Date.now()),
  });
}

export function clearSessionCookies(response: Response): void {
  response.clearCookie(ACCESS_COOKIE, { ...BASE, path: '/' });
  response.clearCookie(REFRESH_COOKIE, { ...BASE, path: REFRESH_COOKIE_PATH });
}
