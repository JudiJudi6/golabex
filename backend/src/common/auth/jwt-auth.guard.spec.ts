import { Controller, Get, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ACCESS_COOKIE } from '../../auth/auth.constants.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { SecurityEventsService } from '../../security-events/security-events.service.js';
import type { AuthenticatedRequest } from './auth-user.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { OptionalSession, Public } from './public.decorator.js';

const SECRET = 'unit-test-secret-unit-test-secret-0001';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const SESSION_ID = '22222222-2222-4222-8222-222222222222';

@Controller()
class Routes {
  @OptionalSession()
  @Get('optional')
  optional(): void {}

  @Public()
  @Get('public')
  open(): void {}

  @Get('protected')
  guarded(): void {}
}

function setup(session: unknown = null) {
  const jwt = new JwtService({ secret: SECRET });
  const prisma = { session: { findUnique: jest.fn(() => Promise.resolve(session)) } };
  const events = { recordAggregated: jest.fn(() => Promise.resolve()) };
  const guard = new JwtAuthGuard(new Reflector(), jwt, prisma as unknown as PrismaService, events as unknown as SecurityEventsService);
  const run = (handler: keyof Routes, cookies: Record<string, string>) => {
    const request = { cookies, headers: {}, ip: '127.0.0.1' } as unknown as AuthenticatedRequest;
    const context = {
      getHandler: (): unknown => Reflect.get(Routes.prototype, handler),
      getClass: () => Routes,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  };
  return { jwt, run };
}

describe('JwtAuthGuard optional session (D36)', () => {
  it('VX18 treats a request without the access cookie as a guest', async () => {
    const { run } = setup();
    const { request, result } = run('optional', {});
    await expect(result).resolves.toBe(true);
    expect(request.user).toBeUndefined();
  });

  it('VX18 rejects an invalid access cookie with 401 instead of serving the guest view', async () => {
    const { run } = setup();
    await expect(run('optional', { [ACCESS_COOKIE]: 'not-a-jwt' }).result).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('VX18 rejects a cookie of a revoked session with 401', async () => {
    const { jwt, run } = setup({
      userId: USER_ID,
      mfa: false,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(),
      user: { id: USER_ID, role: 'BUYER', status: 'ACTIVE' },
    });
    const token = await jwt.signAsync({ sub: USER_ID, sid: SESSION_ID });
    await expect(run('optional', { [ACCESS_COOKIE]: token }).result).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('VX18 attaches the user of a valid session, including the MFA flag', async () => {
    const { jwt, run } = setup({
      userId: USER_ID,
      mfa: true,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: { id: USER_ID, role: 'ADMIN', status: 'ACTIVE' },
    });
    const token = await jwt.signAsync({ sub: USER_ID, sid: SESSION_ID });
    const { request, result } = run('optional', { [ACCESS_COOKIE]: token });
    await expect(result).resolves.toBe(true);
    expect(request.user).toEqual({ id: USER_ID, role: 'ADMIN', sessionId: SESSION_ID, mfa: true });
  });

  it('VX18 keeps plain public routes independent of a stale cookie', async () => {
    const { run } = setup();
    const { request, result } = run('open', { [ACCESS_COOKIE]: 'not-a-jwt' });
    await expect(result).resolves.toBe(true);
    expect(request.user).toBeUndefined();
  });

  it('VX18 still rejects a protected route without the cookie', async () => {
    const { run } = setup();
    await expect(run('guarded', {}).result).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});
