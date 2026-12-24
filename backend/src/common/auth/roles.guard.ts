import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '../../generated/prisma/client.js';
import { SecurityEventsService } from '../../security-events/security-events.service.js';
import { ApiError } from '../errors/api-error.js';
import type { ErrorCodeName } from '../errors/error-codes.js';
import { requestContext } from '../http/request-context.js';
import type { AuthenticatedRequest, AuthUser } from './auth-user.js';
import { IS_PUBLIC } from './public.decorator.js';
import { ALLOW_WITHOUT_MFA, ROLES } from './roles.decorator.js';

type DenialReason = 'roles_missing' | 'role' | 'mfa_required';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly events: SecurityEventsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) === true) {
      return true;
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (user === undefined) {
      throw new ApiError('UNAUTHENTICATED');
    }
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES, targets);
    if (roles === undefined || roles.length === 0) {
      return this.deny(request, user, 'roles_missing', 'FORBIDDEN');
    }
    if (!roles.includes(user.role)) {
      return this.deny(request, user, 'role', 'FORBIDDEN');
    }
    if (user.role === 'ADMIN' && !user.mfa && this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_MFA, targets) !== true) {
      return this.deny(request, user, 'mfa_required', 'MFA_REQUIRED');
    }
    return true;
  }

  private async deny(request: AuthenticatedRequest, user: AuthUser, reason: DenialReason, code: ErrorCodeName): Promise<never> {
    await this.events.record({
      type: 'ACCESS_DENIED',
      severity: 'WARN',
      context: requestContext(request),
      userId: user.id,
      details: { reason, route: `${request.method} ${routePath(request)}` },
    });
    throw new ApiError(code);
  }
}

function routePath(request: AuthenticatedRequest): string {
  const route = (request as { route?: { path?: unknown } }).route;
  return typeof route?.path === 'string' ? route.path : 'unknown';
}
