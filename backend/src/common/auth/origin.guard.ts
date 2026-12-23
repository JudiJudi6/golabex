import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../../config/app-config.js';
import { ApiError } from '../errors/api-error.js';
import { STATE_CHANGING_METHODS } from '../security.constants.js';

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!STATE_CHANGING_METHODS.has(request.method)) {
      return true;
    }
    if (request.headers.origin !== this.config.appOrigin) {
      throw new ApiError('ORIGIN_REJECTED');
    }
    return true;
  }
}
