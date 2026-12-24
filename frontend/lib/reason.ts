import { ApiFailure } from './api-client';

export const REASON_LENGTH = { min: 5, max: 500 } as const;
export const REASON_MESSAGES = { reason: 'Use 5-500 characters.' };

export function checkedReason(value: string | undefined): string {
  const reason = value ?? '';
  const length = reason.trim().length;
  if (length < REASON_LENGTH.min || reason.length > REASON_LENGTH.max) {
    throw new ApiFailure(0, 'VALIDATION_FAILED', null, [{ field: 'reason', code: 'isLength' }]);
  }
  return reason;
}
