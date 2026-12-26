import type { AppConfig } from '../config/app-config.js';
import type { MailService } from '../mail/mail.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SECURITY_ALERT_COOLDOWN_MS, SECURITY_ALERT_LOOKBACK_MS } from './security-alerts.constants.js';
import { SecurityAlertsService } from './security-alerts.service.js';

type Row = { id: string; type: string; createdAt: Date; requestId: string | null };

describe('SecurityAlertsService', () => {
  const start = new Date('2026-12-25T10:00:00Z');
  const send = jest.fn<Promise<boolean>, [{ data: { type: string; count: number } }]>();
  let rows: Row[];
  let alerts: SecurityAlertsService;

  beforeEach(() => {
    jest.useFakeTimers({ now: start });
    send.mockReset().mockResolvedValue(true);
    rows = [];
    const findMany = ({ where }: { where: { createdAt: { gte: Date } } }) =>
      Promise.resolve(rows.filter(({ createdAt }) => createdAt >= where.createdAt.gte));
    alerts = new SecurityAlertsService(
      { securityEvent: { findMany } } as unknown as PrismaService,
      { send } as unknown as MailService,
      { mail: { securityAlertEmail: 'alerts@golabex.example' } } as unknown as AppConfig,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const happens = (type: string) => rows.push({ id: `${type}-${rows.length}`, type, createdAt: new Date(), requestId: `req-${rows.length}` });
  const sent = () => send.mock.calls.map(([{ data }]) => ({ type: data.type, count: data.count }));

  it('VE43 groups events by type and reports each event once', async () => {
    happens('PAYMENT_MISMATCH');
    happens('PAYMENT_MISMATCH');
    happens('REFRESH_TOKEN_REUSE');
    await alerts.sendPending();
    await alerts.sendPending();
    expect(sent()).toEqual([
      { type: 'PAYMENT_MISMATCH', count: 2 },
      { type: 'REFRESH_TOKEN_REUSE', count: 1 },
    ]);
    expect(send.mock.calls[0]?.[0]).toEqual({
      to: 'alerts@golabex.example',
      template: 'security-alert',
      data: { type: 'PAYMENT_MISMATCH', count: 2, firstAt: start, lastAt: start, requestId: 'req-1' },
    });
  });

  it('VE43 holds later events of a type for ten minutes and then counts them all', async () => {
    happens('PAYMENT_MISMATCH');
    await alerts.sendPending();
    jest.advanceTimersByTime(1_000);
    happens('PAYMENT_MISMATCH');
    happens('PAYMENT_MISMATCH');
    jest.advanceTimersByTime(SECURITY_ALERT_COOLDOWN_MS - 2_000);
    await alerts.sendPending();
    expect(sent()).toHaveLength(1);
    jest.advanceTimersByTime(1_000);
    await alerts.sendPending();
    expect(sent()).toEqual([
      { type: 'PAYMENT_MISMATCH', count: 1 },
      { type: 'PAYMENT_MISMATCH', count: 2 },
    ]);
  });

  it('VE43 stays silent when an old event leaves the window', async () => {
    happens('PAYMENT_MISMATCH');
    await alerts.sendPending();
    jest.advanceTimersByTime(SECURITY_ALERT_LOOKBACK_MS + 1);
    await alerts.sendPending();
    expect(sent()).toHaveLength(1);
  });

  it('VE43 tries again in the next pass when sending throws', async () => {
    happens('PAYMENT_MISMATCH');
    send.mockRejectedValueOnce(new Error('database is down'));
    await expect(alerts.sendPending()).rejects.toThrow('database is down');
    await alerts.sendPending();
    expect(sent()).toEqual([
      { type: 'PAYMENT_MISMATCH', count: 1 },
      { type: 'PAYMENT_MISMATCH', count: 1 },
    ]);
  });

  it('VE43 tries again in the next pass when the alert was not delivered', async () => {
    happens('PAYMENT_MISMATCH');
    send.mockResolvedValueOnce(false);
    await alerts.sendPending();
    happens('PAYMENT_MISMATCH');
    await alerts.sendPending();
    await alerts.sendPending();
    expect(sent()).toEqual([
      { type: 'PAYMENT_MISMATCH', count: 1 },
      { type: 'PAYMENT_MISMATCH', count: 2 },
    ]);
  });
});
