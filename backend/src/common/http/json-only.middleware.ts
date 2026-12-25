import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../errors/api-error.js';
import { MULTIPART_ROUTE, STATE_CHANGING_METHODS } from '../security.constants.js';

@Injectable()
export class JsonOnlyMiddleware implements NestMiddleware {
  use(request: Request, _response: Response, next: NextFunction): void {
    if (STATE_CHANGING_METHODS.has(request.method) && hasBody(request) && !request.is('application/json') && !isPhotoUpload(request)) {
      throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
    }
    next();
  }
}

function isPhotoUpload(request: Request): boolean {
  const path = request.originalUrl.split('?')[0] ?? '';
  return request.method === 'POST' && MULTIPART_ROUTE.test(path) && request.is('multipart/form-data') === 'multipart/form-data';
}

function hasBody(request: Request): boolean {
  const length = request.headers['content-length'];
  return request.headers['transfer-encoding'] !== undefined || (length !== undefined && length !== '0');
}
