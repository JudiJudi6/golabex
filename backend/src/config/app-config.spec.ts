import { parseConfig } from './app-config.js';

const validEnv = {
  NODE_ENV: 'development',
  APP_ORIGIN: 'http://localhost:8080',
  DATABASE_URL: 'postgresql://golabex_app:secret@postgres:5432/golabex',
  JWT_ACCESS_SECRET: 'j'.repeat(64),
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  MAIL_TRANSPORT: 'mailpit',
  MAIL_DAILY_BUDGET: '500',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: `sb_secret_${'k'.repeat(31)}`,
  SUPABASE_BUCKET: 'pigeon-photos',
  STRIPE_SECRET_KEY: `sk_test_${'s'.repeat(24)}`,
  STRIPE_WEBHOOK_SECRET: `whsec_${'w'.repeat(24)}`,
};

function errorsFor(env: Record<string, string | undefined>): string[] {
  const result = parseConfig(env);
  return result.ok ? [] : result.errors;
}

describe('parseConfig', () => {
  it('accepts a complete development configuration', () => {
    expect(parseConfig(validEnv).ok).toBe(true);
  });

  it('V38 rejects start without JWT_ACCESS_SECRET and names the variable', () => {
    expect(errorsFor({ ...validEnv, JWT_ACCESS_SECRET: undefined })).toEqual([
      expect.stringMatching(/^CONFIG_INVALID JWT_ACCESS_SECRET: is required/),
    ]);
  });

  it('V38 refuses to start without Supabase storage settings and names each variable', () => {
    const errors = errorsFor({ ...validEnv, SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_BUCKET: undefined });
    expect(errors).toEqual([
      expect.stringMatching(/^CONFIG_INVALID SUPABASE_URL: is required/),
      expect.stringMatching(/^CONFIG_INVALID SUPABASE_SERVICE_ROLE_KEY: is required/),
      expect.stringMatching(/^CONFIG_INVALID SUPABASE_BUCKET: is required/),
    ]);
  });

  it('V38 rejects a plain-http or path-carrying Supabase URL, a short key and a malformed bucket', () => {
    expect(errorsFor({ ...validEnv, SUPABASE_URL: 'http://project.supabase.co' })[0]).toMatch(/^CONFIG_INVALID SUPABASE_URL/);
    expect(errorsFor({ ...validEnv, SUPABASE_URL: 'https://project.supabase.co/storage' })[0]).toMatch(/^CONFIG_INVALID SUPABASE_URL/);
    expect(errorsFor({ ...validEnv, SUPABASE_SERVICE_ROLE_KEY: 'short' })[0]).toMatch(/^CONFIG_INVALID SUPABASE_SERVICE_ROLE_KEY/);
    expect(errorsFor({ ...validEnv, SUPABASE_BUCKET: '../etc' })[0]).toMatch(/^CONFIG_INVALID SUPABASE_BUCKET/);
  });

  it('V38 never puts the storage key into an error message', () => {
    const key = `sb_secret_ with a space ${'x'.repeat(20)}`;
    expect(errorsFor({ ...validEnv, SUPABASE_SERVICE_ROLE_KEY: key }).join('\n')).not.toContain('sb_secret_');
  });

  it('VX01 refuses to start without the Stripe key and webhook secret', () => {
    expect(errorsFor({ ...validEnv, STRIPE_SECRET_KEY: undefined, STRIPE_WEBHOOK_SECRET: '' })).toEqual([
      expect.stringMatching(/^CONFIG_INVALID STRIPE_SECRET_KEY: is required/),
      expect.stringMatching(/^CONFIG_INVALID STRIPE_WEBHOOK_SECRET: is required/),
    ]);
  });

  it.each(['sk', 'rk'])('VX01 rejects a live %s key and never prints it, but accepts the test one', (kind) => {
    const live = `${kind}_live_${'s'.repeat(24)}`;
    const errors = errorsFor({ ...validEnv, STRIPE_SECRET_KEY: live });
    expect(errors).toEqual([expect.stringMatching(/^CONFIG_INVALID STRIPE_SECRET_KEY: must be a test mode key/)]);
    expect(errors.join('')).not.toContain(live);
    expect(errorsFor({ ...validEnv, STRIPE_SECRET_KEY: `${kind}_test_${'s'.repeat(24)}` })).toEqual([]);
  });

  it('VX01 rejects a webhook secret of another kind', () => {
    expect(errorsFor({ ...validEnv, STRIPE_WEBHOOK_SECRET: `sk_test_${'s'.repeat(24)}` })).toEqual([
      expect.stringMatching(/^CONFIG_INVALID STRIPE_WEBHOOK_SECRET: must start with whsec_/),
    ]);
  });

  it('VX01 rejects mailpit transport in production', () => {
    expect(errorsFor({ ...validEnv, NODE_ENV: 'production', APP_ORIGIN: 'https://golabex.example' })).toEqual([
      expect.stringMatching(/^CONFIG_INVALID MAIL_TRANSPORT: mailpit is allowed only/),
    ]);
  });

  it.each(['0', '3', '4.5', 'many'])('VE47 rejects a daily e-mail budget of %s, which would leave a pool empty', (budget) => {
    expect(errorsFor({ ...validEnv, MAIL_DAILY_BUDGET: budget })).toEqual([
      expect.stringMatching(/^CONFIG_INVALID MAIL_DAILY_BUDGET: must be an integer of at least 4/),
    ]);
  });

  it.each([
    'http://golabex.example',
    'https://golabex.example:80',
    'https://golabex.example:443',
    'https://golabex.example:8443',
    'https://golabex.example,www.golabex.example',
    'https://*.golabex.example',
    'https://*',
    'https://golabex.example.',
    'https://localhost',
    'https://127.0.0.1',
    'https://[::1]',
  ])('VE51 rejects %s as the production origin', (APP_ORIGIN) => {
    expect(errorsFor({ ...validEnv, NODE_ENV: 'production', APP_ORIGIN })).toContainEqual(
      expect.stringMatching(/^CONFIG_INVALID APP_ORIGIN: must be https:\/\/ and one domain name without a port in production/),
    );
  });

  it('VX01 rejects missing or misspelled NODE_ENV', () => {
    expect(errorsFor({ ...validEnv, NODE_ENV: undefined })[0]).toMatch(/^CONFIG_INVALID NODE_ENV/);
    expect(errorsFor({ ...validEnv, NODE_ENV: 'prod' })[0]).toMatch(/^CONFIG_INVALID NODE_ENV/);
  });

  it('VX01 reports every problem in one pass', () => {
    const errors = errorsFor({ ...validEnv, JWT_ACCESS_SECRET: 'short', MFA_ENCRYPTION_KEY: 'abc' });
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/JWT_ACCESS_SECRET/);
    expect(errors[1]).toMatch(/MFA_ENCRYPTION_KEY/);
  });

  it('VX01 never prints the rejected value', () => {
    const secret = 'too-short-secret-value';
    const errors = errorsFor({ ...validEnv, JWT_ACCESS_SECRET: secret, APP_ORIGIN: 'http://evil.example/path' });
    expect(errors.join('\n')).not.toContain(secret);
    expect(errors.join('\n')).not.toContain('evil.example');
  });

  it('VX01 requires Resend settings when the resend transport is selected', () => {
    const errors = errorsFor({ ...validEnv, MAIL_TRANSPORT: 'resend' });
    expect(errors.map((line) => line.split(':')[0])).toEqual([
      'CONFIG_INVALID RESEND_API_KEY',
      'CONFIG_INVALID MAIL_FROM',
      'CONFIG_INVALID SECURITY_ALERT_EMAIL',
    ]);
  });

  it('rejects an origin with a path', () => {
    expect(errorsFor({ ...validEnv, APP_ORIGIN: 'http://localhost:8080/app' })[0]).toMatch(/APP_ORIGIN/);
  });
});
