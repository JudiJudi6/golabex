import { Logger } from '@nestjs/common';
import { type AppConfig, parseConfig } from '../config/app-config.js';
import type { SecurityEventInput, SecurityEventsService } from '../security-events/security-events.service.js';
import { PASSWORD_RESET_TTL_MS } from '../auth/auth.constants.js';
import { MAIL_RETRY_DELAY_MS, MAILPIT_SEND_URL, RESEND_SEND_URL } from './mail.constants.js';
import { MailService } from './mail.service.js';
import { escapeHtml } from './mail.templates.js';

const APP_ORIGIN = 'https://golabex.example';

function config(overrides: Record<string, string> = {}): AppConfig {
  const result = parseConfig({
    NODE_ENV: 'test',
    APP_ORIGIN,
    DATABASE_URL: 'postgresql://user:pass@localhost/db',
    JWT_ACCESS_SECRET: 'x'.repeat(32),
    MFA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    MAIL_TRANSPORT: 'mailpit',
    MAIL_DAILY_BUDGET: '500',
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'unit-storage-key-'.repeat(2),
    SUPABASE_BUCKET: 'pigeon-photos',
    STRIPE_SECRET_KEY: `sk_test_${'s'.repeat(24)}`,
    STRIPE_WEBHOOK_SECRET: `whsec_${'w'.repeat(24)}`,
    ...overrides,
  });
  if (!result.ok) {
    throw new Error(result.errors.join('\n'));
  }
  return result.config;
}

function setup(appConfig = config()) {
  const recorded: SecurityEventInput[] = [];
  const events = {
    record: jest.fn((input: SecurityEventInput) => {
      recorded.push(input);
      return Promise.resolve();
    }),
  };
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
  return { mail: new MailService(appConfig, events as unknown as SecurityEventsService), recorded, fetchMock };
}

type FetchMock = jest.SpiedFunction<typeof fetch>;

function sentBody(fetchMock: FetchMock, call = 0): Record<string, unknown> {
  const init = fetchMock.mock.calls[call]?.[1] as RequestInit;
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

describe('MailService', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('sends through the Mailpit API without credentials', async () => {
    const { mail, fetchMock } = setup();
    await mail.send({ to: 'jan@example.com', template: 'verify-email', data: { token: 'abc' } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(MAILPIT_SEND_URL);
    expect(init.headers).not.toHaveProperty('Authorization');
    expect(sentBody(fetchMock)).toMatchObject({ To: [{ Email: 'jan@example.com' }] });
  });

  it('sends through the Resend API with the bearer key and configured sender', async () => {
    const { mail, fetchMock } = setup(
      config({
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: 're_test_key',
        MAIL_FROM: 'GolabEx <no-reply@golabex.example>',
        SECURITY_ALERT_EMAIL: 'alerts@golabex.example',
      }),
    );
    await mail.send({ to: 'jan@example.com', template: 'password-changed', data: { signedOut: 'all' } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(RESEND_SEND_URL);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer re_test_key' });
    expect(sentBody(fetchMock)).toMatchObject({ from: 'GolabEx <no-reply@golabex.example>', to: ['jan@example.com'] });
  });

  it('V19 builds links from APP_ORIGIN and keeps the token in the URL fragment', async () => {
    const { mail, fetchMock } = setup();
    await mail.send({ to: 'jan@example.com', template: 'password-reset', data: { token: 'tok_123' } });
    expect(sentBody(fetchMock)['Text']).toContain(`${APP_ORIGIN}/reset-password#token=tok_123`);
  });

  it('VE19 suppresses a second account-locked email to the same address within an hour', async () => {
    const { mail, fetchMock, recorded } = setup();
    await mail.send({ to: 'Jan@Example.com', template: 'account-locked', data: { minutes: 15 } });
    await mail.send({ to: 'jan@example.com', template: 'account-locked', data: { minutes: 15 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(recorded).toEqual([{ type: 'EMAIL_SUPPRESSED', severity: 'WARN', details: { template: 'account-locked' } }]);
  });

  it('VE19 stops sending after the daily budget is used and starts again the next day', async () => {
    jest.useFakeTimers();
    const { mail, fetchMock, recorded } = setup(config({ MAIL_DAILY_BUDGET: '8' }));
    for (const to of ['a@example.com', 'b@example.com', 'c@example.com']) {
      await mail.send({ to, template: 'password-changed', data: { signedOut: 'all' } });
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(recorded.map((event) => event.type)).toEqual(['EMAIL_SUPPRESSED']);
    jest.advanceTimersByTime(24 * 60 * 60_000);
    expect(await mail.send({ to: 'c@example.com', template: 'password-changed', data: { signedOut: 'all' } })).toBe(true);
  });

  it('VE47 gives strangers, resets and notices separate shares of the daily budget', async () => {
    const { mail, recorded } = setup(config({ MAIL_DAILY_BUDGET: '8' }));
    const token = 'abc';
    const accepted = async (count: number, send: (to: string) => Promise<boolean>) => {
      const results: boolean[] = [];
      for (let i = 0; i < count; i += 1) {
        results.push(await send(`user-${i}@example.com`));
      }
      return results.filter(Boolean).length;
    };
    expect(await accepted(2, (to) => mail.send({ to, template: 'verify-email', data: { token } }))).toBe(2);
    expect(await accepted(1, (to) => mail.send({ to, template: 'account-locked', data: { minutes: 15 } }))).toBe(1);
    expect(await accepted(3, (to) => mail.send({ to, template: 'password-reset', data: { token }, budgetPool: 'bulk' }))).toBe(1);
    expect(await accepted(3, (to) => mail.send({ to: `locked-${to}`, template: 'account-locked', data: { minutes: 15 } }))).toBe(0);
    expect(await accepted(4, (to) => mail.send({ to: `active-${to}`, template: 'password-reset', data: { token } }))).toBe(2);
    expect(await accepted(3, (to) => mail.send({ to, template: 'password-changed', data: { signedOut: 'all' } }))).toBe(2);
    expect(new Set(recorded.map((event) => event.type))).toEqual(new Set(['EMAIL_SUPPRESSED']));
  });

  it('VE45 refuses a fourth reset email only while three delivered links still work', async () => {
    jest.useFakeTimers();
    const { mail } = setup();
    const reset = () => mail.send({ to: 'jan@example.com', template: 'password-reset', data: { token: 'abc' } });
    expect([await reset(), await reset(), await reset(), await reset()]).toEqual([true, true, true, false]);
    jest.advanceTimersByTime(PASSWORD_RESET_TTL_MS);
    expect(await reset()).toBe(true);
  });

  it('VE43 does not count undelivered emails towards the limit of the address or the daily budget', async () => {
    jest.useFakeTimers();
    const { mail, fetchMock } = setup(config({ MAIL_DAILY_BUDGET: '4' }));
    const locked = () => mail.send({ to: 'jan@example.com', template: 'account-locked', data: { minutes: 15 } });
    const changed = () => mail.send({ to: 'jan@example.com', template: 'password-changed', data: { signedOut: 'all' } });
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    const failing = Promise.all([locked(), changed()]);
    await jest.advanceTimersByTimeAsync(MAIL_RETRY_DELAY_MS);
    expect(await failing).toEqual([false, false]);
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    expect([await locked(), await changed()]).toEqual([true, true]);
    expect([await locked(), await changed()]).toEqual([false, false]);
  });

  it('VE43 does not give the budget of a new day back for an email that failed after midnight', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-25T23:59:59Z') });
    const { mail, fetchMock } = setup(config({ MAIL_DAILY_BUDGET: '4' }));
    const changed = (to: string) => mail.send({ to, template: 'password-changed', data: { signedOut: 'all' } });
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    const failing = changed('late@example.com');
    await jest.advanceTimersByTimeAsync(MAIL_RETRY_DELAY_MS / 2);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    expect(await changed('first@example.com')).toBe(true);
    await jest.advanceTimersByTimeAsync(MAIL_RETRY_DELAY_MS);
    expect(await failing).toBe(false);
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    expect(await changed('second@example.com')).toBe(false);
  });

  it('VE43 sends security alerts after the daily budget is used and never spends it', async () => {
    const { mail, fetchMock, recorded } = setup(config({ MAIL_DAILY_BUDGET: '4' }));
    const at = new Date('2026-12-25T10:00:00Z');
    const alert = { type: 'PAYMENT_MISMATCH', count: 2, firstAt: at, lastAt: at, requestId: 'req-1' };
    const customer = { to: 'jan@example.com', template: 'password-changed', data: { signedOut: 'all' } } as const;
    await mail.send({ to: 'alerts@example.com', template: 'security-alert', data: alert });
    await mail.send(customer);
    await mail.send(customer);
    await mail.send({ to: 'alerts@example.com', template: 'security-alert', data: alert });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(recorded.map((event) => event.type)).toEqual(['EMAIL_SUPPRESSED']);
    expect(sentBody(fetchMock)['Text']).toBe(
      `2 high severity events of type PAYMENT_MISMATCH between 25 December 2026 at 10:00 UTC and 25 December 2026 at 10:00 UTC. Request id of the last one: req-1.\n\n${APP_ORIGIN}/admin/events?severity=HIGH&type=PAYMENT_MISMATCH`,
    );
  });

  it('VE14 retries once and records EMAIL_FAILED without the token when delivery keeps failing', async () => {
    jest.useFakeTimers();
    const { mail, fetchMock, recorded } = setup();
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    const sending = mail.send({ to: 'jan@example.com', template: 'verify-email', data: { token: 'secret-token' } });
    await jest.advanceTimersByTimeAsync(MAIL_RETRY_DELAY_MS);
    expect(await sending).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(recorded).toEqual([{ type: 'EMAIL_FAILED', severity: 'WARN', details: { template: 'verify-email' } }]);
  });

  it('delivers on the retry after one failure', async () => {
    jest.useFakeTimers();
    const { mail, fetchMock, recorded } = setup();
    fetchMock.mockRejectedValueOnce(new Error('connection reset'));
    const sending = mail.send({ to: 'jan@example.com', template: 'password-changed', data: { signedOut: 'all' } });
    await jest.advanceTimersByTimeAsync(MAIL_RETRY_DELAY_MS);
    await sending;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(recorded).toEqual([]);
  });

  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});
