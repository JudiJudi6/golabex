export type NodeEnv = 'development' | 'test' | 'production';
export type MailTransport = 'resend' | 'mailpit';

export abstract class AppConfig {
  abstract readonly nodeEnv: NodeEnv;
  abstract readonly appOrigin: string;
  abstract readonly databaseUrl: string;
  abstract readonly jwtAccessSecret: string;
  abstract readonly mfaEncryptionKey: Buffer;
  abstract readonly mail: MailConfig;
  abstract readonly storage: StorageConfig;
  abstract readonly stripe: StripeConfig;
}

export type StorageConfig = { readonly url: string; readonly serviceRoleKey: string; readonly bucket: string };

export type StripeConfig = { readonly secretKey: string; readonly webhookSecret: string };

export type MailConfig =
  | { readonly transport: 'mailpit'; readonly dailyBudget: number; readonly securityAlertEmail: string }
  | {
      readonly transport: 'resend';
      readonly dailyBudget: number;
      readonly resendApiKey: string;
      readonly from: string;
      readonly securityAlertEmail: string;
    };

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; errors: string[] };

const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];
const PRODUCTION_ORIGIN_PATTERN = /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z](?:[a-z0-9-]*[a-z0-9])?$/;
const MIN_JWT_SECRET_BYTES = 32;
const MFA_KEY_BYTES = 32;
const MIN_STORAGE_KEY_LENGTH = 32;
const BUCKET_PATTERN = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const STRIPE_TEST_KEY_PATTERN = /^(?:sk|rk)_test_[A-Za-z0-9]{16,}$/;
const STRIPE_WEBHOOK_SECRET_PATTERN = /^whsec_[A-Za-z0-9+/=_-]{16,}$/;
const LOCAL_SECURITY_ALERT_EMAIL = 'security@golabex.local';
const STORAGE_FIX = 'copy it from Supabase Project Settings into .env (README)';

export function parseConfig(env: NodeJS.ProcessEnv): ConfigResult {
  const errors: string[] = [];
  const fail = (name: string, rule: string, fix: string) => {
    errors.push(`CONFIG_INVALID ${name}: ${rule}. Fix: ${fix}`);
  };
  const required = (name: string, fix = 'run pnpm env:init or set it in .env'): string => {
    const value = env[name];
    if (value === undefined || value === '') {
      fail(name, 'is required', fix);
      return '';
    }
    return value;
  };

  const nodeEnvRaw = required('NODE_ENV');
  const nodeEnv = NODE_ENVS.find((candidate) => candidate === nodeEnvRaw);
  if (nodeEnvRaw !== '' && nodeEnv === undefined) {
    fail('NODE_ENV', 'must be development, test or production', 'set NODE_ENV=development locally');
  }

  const appOrigin = required('APP_ORIGIN');
  if (appOrigin !== '' && !isOrigin(appOrigin)) {
    fail('APP_ORIGIN', 'must be an origin like https://example.com without path', 'use http://localhost:8080 locally');
  }

  if (nodeEnv === 'production' && appOrigin !== '' && !PRODUCTION_ORIGIN_PATTERN.test(appOrigin)) {
    fail('APP_ORIGIN', 'must be https:// and one domain name without a port in production', 'set APP_DOMAIN to a lower-case domain, in Punycode if needed');
  }

  const databaseUrl = required('DATABASE_URL', 'docker compose builds it from DB_APP_PASSWORD');
  if (databaseUrl !== '' && !databaseUrl.startsWith('postgresql://')) {
    fail('DATABASE_URL', 'must be a postgresql:// URL', 'let docker compose build it from DB_APP_PASSWORD');
  }

  const jwtAccessSecret = required('JWT_ACCESS_SECRET');
  if (jwtAccessSecret !== '' && Buffer.byteLength(jwtAccessSecret) < MIN_JWT_SECRET_BYTES) {
    fail('JWT_ACCESS_SECRET', `must be at least ${MIN_JWT_SECRET_BYTES} bytes`, 'clear it and run pnpm env:init');
  }

  const mfaKeyRaw = required('MFA_ENCRYPTION_KEY');
  const mfaEncryptionKey = Buffer.from(mfaKeyRaw, 'base64');
  if (mfaKeyRaw !== '' && mfaEncryptionKey.length !== MFA_KEY_BYTES) {
    fail('MFA_ENCRYPTION_KEY', `must be ${MFA_KEY_BYTES} bytes encoded as base64`, 'clear it and run pnpm env:init');
  }

  const mail = parseMail(env, nodeEnv, required, fail);

  const storageUrl = required('SUPABASE_URL', STORAGE_FIX);
  if (storageUrl !== '' && !(isOrigin(storageUrl) && storageUrl.startsWith('https://'))) {
    fail('SUPABASE_URL', 'must be an https origin without path', 'use https://<project>.supabase.co');
  }
  const serviceRoleKey = required('SUPABASE_SERVICE_ROLE_KEY', STORAGE_FIX);
  if (serviceRoleKey !== '' && (serviceRoleKey.length < MIN_STORAGE_KEY_LENGTH || /\s/.test(serviceRoleKey))) {
    fail('SUPABASE_SERVICE_ROLE_KEY', `must be at least ${MIN_STORAGE_KEY_LENGTH} characters without spaces`, STORAGE_FIX);
  }
  const bucket = required('SUPABASE_BUCKET', 'set SUPABASE_BUCKET=pigeon-photos');
  if (bucket !== '' && !BUCKET_PATTERN.test(bucket)) {
    fail('SUPABASE_BUCKET', 'must be a bucket name of lowercase letters, digits and hyphens', 'set SUPABASE_BUCKET=pigeon-photos');
  }
  const storage = Object.freeze({ url: storageUrl, serviceRoleKey, bucket });

  const stripeKey = required('STRIPE_SECRET_KEY', 'copy the test key from Stripe Dashboard, Developers, API keys into .env (README)');
  if (stripeKey !== '' && !STRIPE_TEST_KEY_PATTERN.test(stripeKey)) {
    fail('STRIPE_SECRET_KEY', 'must be a test mode key', 'use the key that starts with sk_test_, never a live key');
  }
  const webhookSecret = required('STRIPE_WEBHOOK_SECRET', 'run pnpm stripe:secret and paste the printed value into .env');
  if (webhookSecret !== '' && !STRIPE_WEBHOOK_SECRET_PATTERN.test(webhookSecret)) {
    fail('STRIPE_WEBHOOK_SECRET', 'must start with whsec_', 'run pnpm stripe:secret and paste the printed value into .env');
  }
  const stripe = Object.freeze({ secretKey: stripeKey, webhookSecret });

  if (errors.length > 0 || nodeEnv === undefined || mail === undefined) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    config: Object.freeze({ nodeEnv, appOrigin, databaseUrl, jwtAccessSecret, mfaEncryptionKey, mail, storage, stripe }),
  };
}

function parseMail(
  env: NodeJS.ProcessEnv,
  nodeEnv: NodeEnv | undefined,
  required: (name: string, fix?: string) => string,
  fail: (name: string, rule: string, fix: string) => void,
): MailConfig | undefined {
  const transport = required('MAIL_TRANSPORT');
  const budgetRaw = required('MAIL_DAILY_BUDGET');
  const dailyBudget = Number(budgetRaw);
  if (budgetRaw !== '' && (!Number.isInteger(dailyBudget) || dailyBudget < 4)) {
    fail('MAIL_DAILY_BUDGET', 'must be an integer of at least 4', 'set MAIL_DAILY_BUDGET=500');
  }
  if (transport === 'mailpit') {
    if (nodeEnv !== 'development' && nodeEnv !== 'test') {
      fail('MAIL_TRANSPORT', 'mailpit is allowed only when NODE_ENV is development or test', 'use resend');
      return undefined;
    }
    return { transport, dailyBudget, securityAlertEmail: LOCAL_SECURITY_ALERT_EMAIL };
  }
  if (transport === 'resend') {
    return {
      transport,
      dailyBudget,
      resendApiKey: required('RESEND_API_KEY'),
      from: required('MAIL_FROM'),
      securityAlertEmail: required('SECURITY_ALERT_EMAIL'),
    };
  }
  if (transport !== '') {
    fail('MAIL_TRANSPORT', 'must be resend or mailpit', 'set MAIL_TRANSPORT=mailpit locally');
  }
  return undefined;
}

function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value;
  } catch {
    return false;
  }
}
