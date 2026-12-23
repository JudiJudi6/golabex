import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../errors/api-error.js';
import { STATE_CHANGING_METHODS } from '../security.constants.js';

@Injectable()
export class JsonOnlyMiddleware implements NestMiddleware {
  use(request: Request, _response: Response, next: NextFunction): void {
    if (STATE_CHANGING_METHODS.has(request.method) && hasBody(request) && !request.is('application/json')) {
      throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
    }
    next();
  }
}

function hasBody(request: Request): boolean {
  const length = request.headers['content-length'];
  return request.headers['transfer-encoding'] !== undefined || (length !== undefined && length !== '0');
}
