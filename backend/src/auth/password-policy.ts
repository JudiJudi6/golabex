import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ApiError } from '../common/errors/api-error.js';
import { PASSWORD_EMAIL_LOCAL_PART_MIN, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './auth.constants.js';

export type PasswordPolicyViolation =
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'passwordTooCommon'
  | 'passwordContainsEmail';

const COMMON_PASSWORDS: ReadonlySet<string> = new Set(
  readFileSync(join(__dirname, 'common-passwords.txt'), 'utf8')
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line !== ''),
);

export function passwordPolicyViolations(password: string, email: string): PasswordPolicyViolation[] {
  const violations: PasswordPolicyViolation[] = [];
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) {
    violations.push('passwordTooShort');
  }
  if (length > PASSWORD_MAX_LENGTH) {
    violations.push('passwordTooLong');
  }
  const lowered = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lowered)) {
    violations.push('passwordTooCommon');
  }
  const localPart = email.slice(0, email.lastIndexOf('@')).toLowerCase();
  if (localPart.length >= PASSWORD_EMAIL_LOCAL_PART_MIN && lowered.includes(localPart)) {
    violations.push('passwordContainsEmail');
  }
  return violations;
}

export function assertPasswordPolicy(field: string, password: string, email: string): void {
  const violations = passwordPolicyViolations(password, email);
  if (violations.length > 0) {
    throw new ApiError(
      'VALIDATION_FAILED',
      violations.map((code) => ({ field, code })),
    );
  }
}
