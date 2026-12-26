import type { MailTemplateName } from './mail.templates.js';

export const MAIL_TIMEOUT_MS = 10_000;
export const MAIL_RETRY_DELAY_MS = 2_000;
export const MAIL_RATE_WINDOW_MS = 3_600_000;
export const MAILPIT_SEND_URL = 'http://mailpit:8025/api/v1/send';
export const MAILPIT_SENDER = 'no-reply@golabex.local';
export const RESEND_SEND_URL = 'https://api.resend.com/emails';

export const TEMPLATE_OUTSIDE_DAILY_BUDGET: MailTemplateName = 'security-alert';
export const BULK_TEMPLATES: ReadonlySet<MailTemplateName> = new Set(['verify-email', 'registration-attempt', 'outbid']);
export const BULK_BUDGET_SHARE = 0.5;

export const MAIL_LIMITS_PER_HOUR: Readonly<Record<MailTemplateName, number>> = {
  'verify-email': 3,
  'registration-attempt': 1,
  'password-reset': 3,
  'password-changed': 3,
  'account-locked': 1,
  'mfa-enabled': 3,
  'mfa-disabled': 3,
  'mfa-recovery-code-used': 3,
  'account-blocked': 1,
  'breeder-application-decided': 3,
  outbid: 10,
  'auction-won': 10,
  'auction-sold': 10,
  'auction-ended-no-bids': 10,
  'payment-confirmed': 10,
  'auction-blocked': 10,
  'security-alert': 60,
};
