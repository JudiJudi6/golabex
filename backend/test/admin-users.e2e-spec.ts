import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { accessCookie, adminWithMfa, Client, createUser, eventsOf, MailCatcher, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, errorOf } from './create-app.js';

const REASON = 'Repeated fake listings reported by buyers.';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('Admin users', () => {
  let app: INestApplication;
  let mails: MailCatcher;
  let prisma: PrismaService;

  beforeEach(async () => {
    app = await createApp();
    mails = new MailCatcher(app);
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  const client = () => new Client(app);

  const block = (admin: SessionCookies, id: string, reason = REASON) =>
    client().post(`/admin/users/${id}/block`, { reason }, accessCookie(admin));

  const unblock = (admin: SessionCookies, id: string) => client().post(`/admin/users/${id}/unblock`, undefined, accessCookie(admin));

  const adminActions = async (adminId: string) =>
    (await eventsOf(app, { userId: adminId, type: 'ADMIN_ACTION' })).map((event) => event.details);

  it('VE32 block signs the target out, records the action and sends one email even when repeated', async () => {
    const admin = await adminWithMfa(app);
    const target = await signedInAs(app, 'BREEDER');
    const response = await block(admin.session, target.id);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: target.id, status: 'BLOCKED', role: 'BREEDER' });
    expect(response.body).not.toHaveProperty('passwordHash');
    expect((await client().get('/auth/me', accessCookie(target.session))).status).toBe(401);
    expect(await prisma.session.count({ where: { userId: target.id, revokedAt: null } })).toBe(0);
    const again = await block(admin.session, target.id);
    expect(again.status).toBe(200);
    expect(await adminActions(admin.id)).toEqual([{ action: 'block_user', targetUserId: target.id, reason: REASON, blockedAuctions: 0 }]);
    const blockedMails = (await mails.sent()).filter((mail) => mail.to === target.email);
    expect(blockedMails.map((mail) => mail.subject)).toEqual(['Your GolabEx account was blocked']);
    expect(blockedMails[0]?.text).not.toContain(REASON);
  });

  it('VE32 refuses to block or unblock an admin, including the acting admin', async () => {
    const admin = await adminWithMfa(app);
    const other = await signedInAs(app, 'ADMIN');
    for (const id of [admin.id, other.id]) {
      for (const response of [await block(admin.session, id), await unblock(admin.session, id)]) {
        expect({ id, status: response.status, code: errorOf(response).code }).toEqual({ id, status: 403, code: 'FORBIDDEN' });
      }
    }
    expect(await prisma.user.findUniqueOrThrow({ where: { id: other.id }, select: { status: true } })).toEqual({ status: 'ACTIVE' });
    expect(await adminActions(admin.id)).toEqual([]);
  });

  it('VE32 answers 400 for a malformed id and 404 for an unknown one', async () => {
    const admin = await adminWithMfa(app);
    const malformed = await block(admin.session, 'not-a-uuid');
    expect(malformed.status).toBe(400);
    expect(errorOf(malformed).code).toBe('VALIDATION_FAILED');
    for (const response of [await block(admin.session, UNKNOWN_ID), await unblock(admin.session, UNKNOWN_ID)]) {
      expect(response.status).toBe(404);
      expect(errorOf(response).code).toBe('NOT_FOUND');
    }
  });

  it.each(['four', 'x'.repeat(501), ' '.repeat(10), '\n'.repeat(10), '  abc  '])('VE32 VX17 rejects the block reason %j', async (reason) => {
    const admin = await adminWithMfa(app);
    const target = await createUser(app);
    const response = await block(admin.session, target.id, reason);
    expect(response.status).toBe(400);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: target.id }, select: { status: true } })).toEqual({ status: 'ACTIVE' });
  });

  it('VE32 unblock restores ACTIVE only for a verified email and is idempotent', async () => {
    const admin = await adminWithMfa(app);
    const verified = await createUser(app);
    await prisma.user.update({ where: { id: verified.id }, data: { emailVerifiedAt: new Date() } });
    const unverified = await createUser(app, 'PENDING_VERIFICATION');
    for (const target of [verified, unverified]) {
      expect((await block(admin.session, target.id)).status).toBe(200);
    }
    expect((await unblock(admin.session, verified.id)).body).toMatchObject({ status: 'ACTIVE' });
    expect((await unblock(admin.session, unverified.id)).body).toMatchObject({ status: 'PENDING_VERIFICATION' });
    const again = await unblock(admin.session, verified.id);
    expect(again.status).toBe(200);
    const unblocks = (await adminActions(admin.id)).filter((details) => (details as { action: string }).action === 'unblock_user');
    expect(unblocks).toHaveLength(2);
  });

  it('V05 lists users with filters and without secrets', async () => {
    const admin = await adminWithMfa(app);
    const target = await createUser(app);
    await prisma.user.update({ where: { id: target.id }, data: { displayName: 'Searchable Loft' } });
    const byName = await client().get('/admin/users?q=searchable%20LOFT', accessCookie(admin.session));
    expect(byName.status).toBe(200);
    expect(byName.body).toMatchObject({ page: 1, pageSize: 20, total: 1 });
    const [item] = (byName.body as { items: Record<string, unknown>[] }).items;
    expect(Object.keys(item ?? {}).sort()).toEqual(['createdAt', 'displayName', 'email', 'id', 'mfaEnabled', 'role', 'status']);
    const admins = await client().get('/admin/users?role=ADMIN', accessCookie(admin.session));
    const roles = (admins.body as { items: { role: string }[] }).items.map((user) => user.role);
    expect(new Set(roles)).toEqual(new Set(['ADMIN']));
    for (const query of ['?role=ROOT', '?status=DELETED', '?page=0', `?q=${'x'.repeat(101)}`]) {
      const bad = await client().get(`/admin/users${query}`, accessCookie(admin.session));
      expect({ query, status: bad.status }).toEqual({ query, status: 400 });
    }
  });
});
