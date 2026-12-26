import { PASSWORD_RESET_TTL_MS } from '../auth/auth.constants.js';
import type { MailTemplateName } from './mail.templates.js';

export const MAIL_TIMEOUT_MS = 10_000;
export const MAIL_RETRY_DELAY_MS = 2_000;
export const MAIL_RATE_WINDOW_MS = 3_600_000;
export const MAILPIT_SEND_URL = 'http://mailpit:8025/api/v1/send';
export const MAILPIT_SENDER = 'no-reply@golabex.local';
export const RESEND_SEND_URL = 'https://api.resend.com/emails';

export const TEMPLATE_OUTSIDE_DAILY_BUDGET: MailTemplateName = 'security-alert';

export type BudgetPool = 'bulk' | 'recovery' | 'notices';

export const BUDGET_POOL_SHARES: Readonly<Record<BudgetPool, number>> = { bulk: 0.5, recovery: 0.25, notices: 0.25 };
export const TEMPLATE_BUDGET_POOLS: Readonly<Partial<Record<MailTemplateName, BudgetPool>>> = {
  'verify-email': 'bulk',
  'registration-attempt': 'bulk',
  'account-locked': 'bulk',
  outbid: 'bulk',
  'password-reset': 'recovery',
};

export const TEMPLATE_RATE_WINDOWS_MS: Readonly<Partial<Record<MailTemplateName, number>>> = {
  'password-reset': PASSWORD_RESET_TTL_MS,
};
export const MAIL_LIMITS_PER_WINDOW: Readonly<Record<MailTemplateName, number>> = {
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
