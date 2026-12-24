import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '../../generated/prisma/client.js';
import { ApiError } from '../errors/api-error.js';

export type AuthUser = { id: string; role: UserRole; sessionId: string; mfa: boolean };

export type AuthenticatedRequest = Request & { user?: AuthUser };

export const OptionalUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser | undefined => context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthUser => {
  const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  if (user === undefined) {
    throw new ApiError('UNAUTHENTICATED');
  }
  return user;
});
