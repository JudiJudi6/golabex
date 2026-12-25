import { parsePage, pickAllowed } from './list-query';

export const SECURITY_EVENT_TYPES = [
  'REGISTER',
  'EMAIL_VERIFIED',
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGIN_LOCKED',
  'ACCOUNT_LOCKED',
  'LOGOUT',
  'REFRESH_TOKEN_REUSE',
  'REFRESH_TOKEN_REUSE_UNCONFIRMED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET',
  'PASSWORD_CHANGED',
  'BREEDER_APPLICATION_SUBMITTED',
  'ADMIN_ACTION',
  'MFA_ENABLED',
  'MFA_DISABLED',
  'MFA_FAILED',
  'MFA_RECOVERY_CODE_USED',
  'ADMIN_CREATED',
  'SEED_EXECUTED',
  'BID_REJECTED',
  'SUSPICIOUS_BID',
  'WEBHOOK_SIGNATURE_INVALID',
  'PAYMENT_EXPIRED',
  'PAYMENT_NOT_PAID',
  'PAYMENT_MISMATCH',
  'PAID_AFTER_EXPIRY',
  'ORIGIN_REJECTED',
  'ACCESS_DENIED',
  'EMAIL_FAILED',
  'EMAIL_SUPPRESSED',
  'AFTER_COMMIT_FAILED',
] as const;
export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];

export const SEVERITIES = ['INFO', 'WARN', 'HIGH'] as const;
export type Severity = (typeof SEVERITIES)[number];

export type SecurityEvent = {
  id: string;
  createdAt: string;
  type: string;
  severity: Severity;
  user: { id: string; displayName: string } | null;
  ip: string | null;
  requestId: string | null;
  details: unknown;
};

export type EventFilters = {
  type: SecurityEventType | null;
  severity: Severity | null;
  userId: string | null;
  from: string | null;
  to: string | null;
  page: number;
};

export const NO_EVENT_FILTERS: EventFilters = { type: null, severity: null, userId: null, from: null, to: null, page: 1 };

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const INSTANT_PATTERN = /^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z?$/;

export function toInstant(value: string | null): string | null {
  if (value === null || !INSTANT_PATTERN.test(value)) {
    return null;
  }
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

export function toLocalInput(instant: string | null): string {
  if (instant === null) {
    return '';
  }
  const time = new Date(instant);
  const two = (value: number) => String(value).padStart(2, '0');
  const date = `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
  return `${date}T${two(time.getHours())}:${two(time.getMinutes())}`;
}

export function readEventFilters(read: (name: string) => string | null): EventFilters {
  const userId = read('userId');
  return {
    type: pickAllowed(read('type'), SECURITY_EVENT_TYPES),
    severity: pickAllowed(read('severity'), SEVERITIES),
    userId: userId !== null && UUID_PATTERN.test(userId) ? userId : null,
    from: toInstant(read('from')),
    to: toInstant(read('to')),
    page: parsePage(read('page')),
  };
}
