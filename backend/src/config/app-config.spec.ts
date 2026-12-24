import { parseConfig } from './app-config.js';

const validEnv = {
  NODE_ENV: 'development',
  APP_ORIGIN: 'http://localhost:8080',
  DATABASE_URL: 'postgresql://golabex_app:secret@postgres:5432/golabex',
  JWT_ACCESS_SECRET: 'j'.repeat(64),
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  MAIL_TRANSPORT: 'mailpit',
  MAIL_DAILY_BUDGET: '500',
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

  it('VX01 rejects mailpit transport in production', () => {
    expect(errorsFor({ ...validEnv, NODE_ENV: 'production' })).toEqual([
      expect.stringMatching(/^CONFIG_INVALID MAIL_TRANSPORT: mailpit is allowed only/),
    ]);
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
