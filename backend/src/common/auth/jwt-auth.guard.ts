import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService, NotBeforeError, TokenExpiredError } from '@nestjs/jwt';
import { ACCESS_COOKIE } from '../../auth/auth.constants.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SecurityEventsService } from '../../security-events/security-events.service.js';
import { ApiError } from '../errors/api-error.js';
import { requestContext } from '../http/request-context.js';
import type { AuthenticatedRequest } from './auth-user.js';
import { IS_PUBLIC, OPTIONAL_SESSION } from './public.decorator.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Claims = { sub: string; sid: string };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const optionalSession = this.reflector.getAllAndOverride<boolean>(OPTIONAL_SESSION, targets) === true;
    if (!optionalSession && this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) === true) {
      return true;
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = (request.cookies as Record<string, unknown> | undefined)?.[ACCESS_COOKIE];
    if (typeof token !== 'string') {
      if (optionalSession) {
        return true;
      }
      throw new ApiError('UNAUTHENTICATED');
    }
    const claims = await this.verify(token, request);
    const session = await this.prisma.session.findUnique({
      where: { id: claims.sid },
      select: {
        userId: true,
        mfa: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: { id: true, role: true, status: true } },
      },
    });
    if (
      session === null ||
      session.userId !== claims.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE'
    ) {
      throw new ApiError('UNAUTHENTICATED');
    }
    request.user = { id: session.user.id, role: session.user.role, sessionId: claims.sid, mfa: session.mfa };
    return true;
  }

  private async verify(token: string, request: AuthenticatedRequest): Promise<Claims> {
    let payload: Record<string, unknown>;
    try {
      payload = await this.jwt.verifyAsync<Record<string, unknown>>(token);
    } catch (error) {
      if (!(error instanceof TokenExpiredError) && !(error instanceof NotBeforeError)) {
        await this.events.recordAggregated('ACCESS_DENIED', 'WARN', requestContext(request));
      }
      throw new ApiError('UNAUTHENTICATED');
    }
    const { sub, sid } = payload;
    if (typeof sub !== 'string' || typeof sid !== 'string' || !UUID_PATTERN.test(sub) || !UUID_PATTERN.test(sid)) {
      throw new ApiError('UNAUTHENTICATED');
    }
    return { sub, sid };
  }
}
