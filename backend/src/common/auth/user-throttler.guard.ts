import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import type { Response } from 'express';
import { GLOBAL_THROTTLE, USER_THROTTLER } from '../security.constants.js';
import type { AuthenticatedRequest } from './auth-user.js';

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  override async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.throttlers = [{ name: USER_THROTTLER, ttl: GLOBAL_THROTTLE.ttlMs, limit: GLOBAL_THROTTLE.limit }];
  }

  protected override getTracker(request: AuthenticatedRequest): Promise<string> {
    return Promise.resolve(request.user === undefined ? `ip:${request.ip ?? 'unknown'}` : `user:${request.user.id}`);
  }

  protected override throwThrottlingException(context: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(detail.timeToBlockExpire));
    return super.throwThrottlingException(context, detail);
  }
}
