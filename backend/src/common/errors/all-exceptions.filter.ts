import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ApiError, type FieldError } from './api-error.js';
import { SERVICE_BUSY_RETRY_AFTER_SECONDS } from '../security.constants.js';
import { isDatabaseBusy, isDeadlock } from './database-errors.js';
import { ErrorCode, type ErrorCodeName } from './error-codes.js';

const CODE_BY_STATUS: Readonly<Record<number, ErrorCodeName>> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'NOT_FOUND',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'TOO_MANY_REQUESTS',
};

type ErrorBody = {
  error: {
    code: ErrorCodeName;
    message: string;
    requestId: string;
    fields?: FieldError[];
    details?: Record<string, unknown>;
  };
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = typeof request.id === 'string' ? request.id : 'unknown';
    const { code, fields, details } = this.classify(exception, response);
    if (ErrorCode[code].status === 500) {
      this.logger.error({ err: exception, requestId }, 'Unhandled error');
    }
    if (code === 'SERVICE_BUSY' && !(exception instanceof ApiError)) {
      this.logger.warn({ err: exception, requestId }, 'Database busy');
    }
    if (ErrorCode[code].status === 503 && !response.hasHeader('Retry-After')) {
      response.setHeader('Retry-After', String(SERVICE_BUSY_RETRY_AFTER_SECONDS));
    }
    const body: ErrorBody = { error: { code, message: ErrorCode[code].message, requestId } };
    if (fields !== undefined) {
      body.error.fields = fields;
    }
    if (details !== undefined) {
      body.error.details = details;
    }
    response.status(ErrorCode[code].status).json(body);
  }

  private classify(
    exception: unknown,
    response: Response,
  ): { code: ErrorCodeName; fields?: FieldError[]; details?: Record<string, unknown> } {
    if (exception instanceof ApiError) {
      return { code: exception.code, fields: exception.fields, details: exception.details };
    }
    if (exception instanceof ThrottlerException) {
      const retryAfterSeconds = Number(response.getHeader('Retry-After')) || 60;
      response.setHeader('Retry-After', String(retryAfterSeconds));
      return { code: 'TOO_MANY_REQUESTS', details: { retryAfterSeconds } };
    }
    if (isDeadlock(exception) || isDatabaseBusy(exception)) {
      return { code: 'SERVICE_BUSY' };
    }
    const status = exception instanceof HttpException ? exception.getStatus() : statusOfParserError(exception);
    const code = status === undefined ? undefined : CODE_BY_STATUS[status];
    return { code: code ?? 'INTERNAL_ERROR' };
  }
}

function statusOfParserError(exception: unknown): number | undefined {
  if (typeof exception === 'object' && exception !== null && 'type' in exception && 'status' in exception) {
    const status = (exception as { status: unknown }).status;
    return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
  }
  return undefined;
}
