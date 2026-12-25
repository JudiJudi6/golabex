import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppConfig } from '../../config/app-config.js';
import { SecurityEventsService } from '../../security-events/security-events.service.js';
import { ApiError } from '../errors/api-error.js';
import { requestContext } from '../http/request-context.js';
import { STATE_CHANGING_METHODS } from '../security.constants.js';
import { SKIP_ORIGIN_CHECK } from './skip-origin-check.decorator.js';

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(
    private readonly config: AppConfig,
    private readonly events: SecurityEventsService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (!STATE_CHANGING_METHODS.has(request.method) || this.reflector.get<boolean>(SKIP_ORIGIN_CHECK, context.getHandler()) === true) {
      return true;
    }
    if (request.headers.origin !== this.config.appOrigin) {
      await this.events.recordAggregated('ORIGIN_REJECTED', 'WARN', requestContext(request));
      throw new ApiError('ORIGIN_REJECTED');
    }
    return true;
  }
}
