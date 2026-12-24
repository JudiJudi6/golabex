import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env');
const examplePath = join(root, '.env.example');

const generated = {
  POSTGRES_PASSWORD: () => randomBytes(24).toString('base64url'),
  DB_MIGRATOR_PASSWORD: () => randomBytes(24).toString('base64url'),
  DB_APP_PASSWORD: () => randomBytes(24).toString('base64url'),
  JWT_ACCESS_SECRET: () => randomBytes(48).toString('base64'),
  MFA_ENCRYPTION_KEY: () => randomBytes(32).toString('base64'),
  SEED_DEMO_PASSWORD: () => randomBytes(15).toString('base64url'),
};

const developmentDefaults = {
  MAIL_TRANSPORT: 'mailpit',
  MAIL_DAILY_BUDGET: '500',
};

const humanProvided = {
  SUPABASE_URL: 'from stage E4 (photos)',
  SUPABASE_SERVICE_ROLE_KEY: 'from stage E4 (photos)',
  STRIPE_SECRET_KEY: 'from stage E6 (payments), test mode key sk_test_...',
  STRIPE_WEBHOOK_SECRET: 'from stage E6, run: pnpm stripe:secret',
  RESEND_API_KEY: 'only when MAIL_TRANSPORT=resend',
  MAIL_FROM: 'only when MAIL_TRANSPORT=resend',
  SECURITY_ALERT_EMAIL: 'only when MAIL_TRANSPORT=resend',
};

function main(args) {
  if (args.length > 0) {
    console.error('Usage: pnpm env:init');
    return 2;
  }
  if (!existsSync(envPath)) {
    copyFileSync(examplePath, envPath);
    console.log('Created .env from .env.example');
  }
  const original = readFileSync(envPath, 'utf8');
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const filled = [];
  const missing = [];
  const lines = original.split(/\r?\n/).map((line) => {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (!match || match[2] !== '') {
      return line;
    }
    const name = match[1];
    if (name in generated) {
      filled.push(name);
      return `${name}=${generated[name]()}`;
    }
    if (name in developmentDefaults) {
      filled.push(name);
      return `${name}=${developmentDefaults[name]}`;
    }
    if (name in humanProvided) {
      missing.push(name);
    }
    return line;
  });
  writeFileSync(envPath, lines.join(newline));
  chmodSync(envPath, 0o600);
  for (const name of filled) {
    console.log(`Filled ${name}`);
  }
  for (const name of missing) {
    console.log(`Still empty ${name}: ${humanProvided[name]}`);
  }
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`env:init failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  process.exitCode = 1;
}
