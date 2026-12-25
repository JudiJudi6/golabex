import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { AuthenticatedRequest } from './auth-user.js';

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(request: AuthenticatedRequest): Promise<string> {
    return Promise.resolve(request.user === undefined ? `ip:${request.ip ?? 'unknown'}` : `user:${request.user.id}`);
  }
}
