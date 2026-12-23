import type { ValidationError } from 'class-validator';
import { ApiError, type FieldError } from './api-error.js';

export function validationExceptionFactory(errors: ValidationError[]): ApiError {
  return new ApiError('VALIDATION_FAILED', errors.flatMap((error) => flatten(error, '')));
}

function flatten(error: ValidationError, parentPath: string): FieldError[] {
  const field = parentPath === '' ? error.property : `${parentPath}.${error.property}`;
  const own = Object.keys(error.constraints ?? {}).map((code) => ({ field, code }));
  const nested = (error.children ?? []).flatMap((child) => flatten(child, field));
  return [...own, ...nested];
}
