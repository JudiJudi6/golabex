import { HttpException } from '@nestjs/common';
import { ErrorCode, type ErrorCodeName } from './error-codes.js';

export type FieldError = { field: string; code: string };

export class ApiError extends HttpException {
  constructor(
    readonly code: ErrorCodeName,
    readonly fields?: FieldError[],
    readonly details?: Record<string, unknown>,
  ) {
    super(ErrorCode[code].message, ErrorCode[code].status);
  }
}
