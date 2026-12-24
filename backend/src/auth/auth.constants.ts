import { argon2id } from 'argon2';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_INPUT_MAX_LENGTH = 1024;
export const PASSWORD_EMAIL_LOCAL_PART_MIN = 4;
export const MAX_FAILED_LOGINS = 5;
export const FAILED_LOGIN_WINDOW_MINUTES = 15;
export const LOCKOUT_DURATION_MINUTES = 15;
export const ARGON2_OPTIONS = { type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const ARGON2_MAX_CONCURRENCY = 2;
export const ARGON2_MAX_QUEUE = 50;
export const TOKEN_BYTES = 32;
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const MFA_SECRET_FORMAT_VERSION = 1;
export const MFA_IV_BYTES = 12;
export const MFA_TAG_BYTES = 16;
export const RECOVERY_CODE_KEY_INFO = 'golabex-recovery-codes';
export const RECOVERY_CODE_COUNT = 10;
export const RECOVERY_CODE_LENGTH = 20;
export const RECOVERY_CODE_GROUP_LENGTH = 5;
export const RECOVERY_CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
export const MFA_ISSUER = 'GolabEx';
export const EMAIL_MAX_LENGTH = 254;
export const DISPLAY_NAME_PATTERN = /^[\p{L}\p{N} _.-]{3,40}$/u;
export const ADMIN_DISPLAY_NAME = 'Administrator';
export const USER_SEARCH_MAX_LENGTH = 100;
export const MFA_SECRET_BYTES = 20;
export const TOTP_EPOCH_TOLERANCE_SECONDS = 30;
export const TOTP_CODE_PATTERN = /^\d{6}$/;
export const SECOND_FACTOR_INPUT_MAX_LENGTH = 40;
export const SECOND_FACTOR_INPUT_PATTERN = /^(\d{6}|[A-Za-z2-7\s-]{20,40})$/;
export const JWT_ISSUER = 'golabex';
export const JWT_AUDIENCE = 'golabex-api';
export const ACCESS_COOKIE = '__Host-gx_access';
export const MFA_CHALLENGE_COOKIE = '__Host-gx_mfa';
export const MFA_CHALLENGE_AUDIENCE = 'golabex-mfa';
export const MFA_CHALLENGE_TTL_SECONDS = 5 * 60;
export const REFRESH_COOKIE = '__Secure-gx_refresh';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
export const AUTH_THROTTLE_TTL_MS = 60_000;
export const AUTH_THROTTLE_LIMITS = {
  register: 3,
  verifyEmail: 10,
  resendVerification: 3,
  login: 5,
  refresh: 30,
  forgotPassword: 3,
  resetPassword: 5,
  mfaSetup: 5,
  mfaEnable: 5,
  mfaDisable: 5,
  mfaVerify: 5,
  passwordChange: 5,
} as const;
export const REGISTER_ACCEPTED_MESSAGE = 'If the address can be registered, we sent a confirmation email.';
export const EMAIL_ACCEPTED_MESSAGE = 'If an account needs it, we sent an email with the next step.';
