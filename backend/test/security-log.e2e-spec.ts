import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { AfterCommit } from '../src/common/after-commit.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SecurityAlertsService } from '../src/security-events/security-alerts.service.js';
import { SecurityEventsService } from '../src/security-events/security-events.service.js';
import { accessCookie, adminWithMfa, Client, MailCatcher, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, errorOf, TEST_ORIGIN, testConfig } from './create-app.js';

type EventItem = { id: string; type: string; user: { id: string; displayName: string } | null };

describe('Security log', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: MailCatcher;

  beforeAll(async () => {
    app = await createApp(testConfig(), []);
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    mail = new MailCatcher(app);
  });

  afterEach(async () => {
    await app.get(AfterCommit).drain();
    mail.fetchMock.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /admin/security-events', () => {
    let admin: SessionCookies;
    let buyer: { id: string; email: string; session: SessionCookies };

    beforeEach(async () => {
      [{ session: admin }, buyer] = await Promise.all([adminWithMfa(app), signedInAs(app, 'BUYER')]);
    });

    const list = (query: Record<string, string>, session = admin) =>
      new Client(app).get(`/admin/security-events?${new URLSearchParams(query).toString()}`, accessCookie(session));

    const itemsOf = async (query: Record<string, string>) => {
      const response = await list({ userId: buyer.id, ...query });
      expect(response.status).toBe(200);
      return (response.body as { items: EventItem[] }).items.map(({ type }) => type);
    };

    const seed = (createdAt: string, type: 'BID_REJECTED' | 'PAYMENT_MISMATCH', severity: 'WARN' | 'HIGH') =>
      prisma.securityEvent.create({
        data: { createdAt: new Date(createdAt), type, severity, userId: buyer.id, ip: '203.0.113.9', userAgent: 'agent', details: { note: '<b>x</b>' } },
      });

    it('VX26 filters by user, type, severity and time, newest first', async () => {
      await seed('2026-01-10T10:00:00Z', 'BID_REJECTED', 'WARN');
      await seed('2026-01-10T11:00:00Z', 'PAYMENT_MISMATCH', 'HIGH');
      const day = { from: '2026-01-10T00:00:00Z', to: '2026-01-11T00:00:00Z' };
      expect(await itemsOf(day)).toEqual(['PAYMENT_MISMATCH', 'BID_REJECTED']);
      expect(await itemsOf({ ...day, type: 'BID_REJECTED' })).toEqual(['BID_REJECTED']);
      expect(await itemsOf({ ...day, severity: 'HIGH' })).toEqual(['PAYMENT_MISMATCH']);
      expect(await itemsOf({ ...day, from: '2026-01-10T12:00:00+01:00' })).toEqual(['PAYMENT_MISMATCH']);
      expect(await itemsOf({ ...day, to: '2026-01-10T11:00:00Z' })).toEqual(['BID_REJECTED']);
      expect(await itemsOf({ ...day, page: '2' })).toEqual([]);
    });

    it('VX26 returns no e-mail address and no user agent', async () => {
      await seed('2026-01-10T10:00:00Z', 'BID_REJECTED', 'WARN');
      const response = await list({ userId: buyer.id, type: 'BID_REJECTED' });
      const { items } = response.body as { items: EventItem[] };
      expect(Object.keys(items[0] ?? {}).sort()).toEqual(['createdAt', 'details', 'id', 'ip', 'requestId', 'severity', 'type', 'user']);
      expect(Object.keys(items[0]?.user ?? {}).sort()).toEqual(['displayName', 'id']);
      expect(JSON.stringify(items)).not.toContain(buyer.email);
    });

    it.each<Record<string, string>>([
      { type: 'DROP_TABLE' },
      { severity: 'high' },
      { userId: '1' },
      { from: 'yesterday' },
      { from: '2026-01-10' },
      { from: '2026-01-10T10:00:00' },
      { to: '2026-02-30T10:00:00Z' },
      { to: '0000-01-01T00:00:00Z' },
      { page: '0' },
      { email: 'jan@example.com' },
    ])('VX26 rejects the filter %j', async (query) => {
      const response = await list(query);
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
    });

    it('V02 refuses everyone but an admin', async () => {
      expect((await list({}, buyer.session)).status).toBe(403);
      expect((await new Client(app).get('/admin/security-events')).status).toBe(401);
    });
  });

  describe('alerts', () => {
    const alertsFor = async (type: string) => (await mail.sent()).filter(({ subject }) => subject.endsWith(type));

    const insert = (type: string, severity: 'WARN' | 'HIGH') =>
      prisma.securityEvent.create({ data: { type, severity, ip: '203.0.113.9', requestId: 'req-alert', details: { secret: 'inside-details' } } });

    it('VE43 mails one alert for committed HIGH events, without details or IP', async () => {
      const type = `E2E_${randomUUID()}`;
      await insert(type, 'HIGH');
      await insert(type, 'HIGH');
      await insert(`${type}_WARN`, 'WARN');
      await app.get(SecurityAlertsService).sendPending();
      await app.get(SecurityAlertsService).sendPending();
      const [alert, ...others] = await alertsFor(type);
      expect(others).toEqual([]);
      expect(await alertsFor(`${type}_WARN`)).toEqual([]);
      expect(alert?.to).toBe('security@golabex.local');
      expect(alert?.text).toContain('2 high severity events');
      expect(alert?.text).toContain('req-alert');
      expect(alert?.text).toContain(`${TEST_ORIGIN}/admin/events?severity=HIGH&type=${type}`);
      expect(alert?.text).not.toContain('inside-details');
      expect(alert?.text).not.toContain('203.0.113.9');
    });

    it('VE43 sends nothing for an event that was rolled back', async () => {
      const requestId = randomUUID();
      const context = { ip: '203.0.113.9', userAgent: null, requestId };
      await expect(
        prisma.$transaction(async (tx) => {
          await app.get(SecurityEventsService).record({ type: 'PAYMENT_MISMATCH', severity: 'HIGH', context }, tx);
          throw new Error('rolled back');
        }),
      ).rejects.toThrow('rolled back');
      await app.get(SecurityAlertsService).sendPending();
      expect((await mail.sent()).filter(({ text }) => text.includes(requestId))).toEqual([]);
    });
  });
});
