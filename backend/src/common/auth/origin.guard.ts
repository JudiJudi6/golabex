import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../../config/app-config.js';
import { SecurityEventsService } from '../../security-events/security-events.service.js';
import { ApiError } from '../errors/api-error.js';
import { requestContext } from '../http/request-context.js';
import { STATE_CHANGING_METHODS } from '../security.constants.js';

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(
    private readonly config: AppConfig,
    private readonly events: SecurityEventsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (!STATE_CHANGING_METHODS.has(request.method)) {
      return true;
    }
    if (request.headers.origin !== this.config.appOrigin) {
      await this.events.recordAggregated('ORIGIN_REJECTED', 'WARN', requestContext(request));
      throw new ApiError('ORIGIN_REJECTED');
    }
    return true;
  }
}
