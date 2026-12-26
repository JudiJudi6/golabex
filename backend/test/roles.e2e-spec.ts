import { Controller, Get, type INestApplication } from '@nestjs/common';
import { generate } from 'otplib';
import { ALL_ROLES, Roles } from '../src/common/auth/roles.decorator.js';
import type { UserRole } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SecurityEventsService } from '../src/security-events/security-events.service.js';
import { accessCookie, Client, createUser, eventsOf, login, MailCatcher, type SessionCookies, STRONG_PASSWORD } from './auth-helpers.js';
import { createApp, errorOf, testConfig } from './create-app.js';

@Controller('e2e-roles')
class RolesProbeController {
  @Roles('ADMIN')
  @Get('admin')
  admin(): { ok: true } {
    return { ok: true };
  }

  @Roles(...ALL_ROLES)
  @Get('any')
  any(): { ok: true } {
    return { ok: true };
  }

  @Get('undeclared')
  undeclared(): { ok: true } {
    return { ok: true };
  }
}

describe('RolesGuard', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeEach(async () => {
    app = await createApp(testConfig(), [RolesProbeController]);
    new MailCatcher(app);
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  const client = () => new Client(app);

  async function signedIn(role: UserRole) {
    const user = await createUser(app);
    await prisma.user.update({ where: { id: user.id }, data: { role } });
    return { ...user, session: await login(app, user.email) };
  }

  async function denials(userId: string) {
    const events = await eventsOf(app, { userId, type: 'ACCESS_DENIED' });
    return events.map((event) => event.details);
  }

  async function enableMfa(session: SessionCookies) {
    const setup = await client().post('/account/mfa/setup', { currentPassword: STRONG_PASSWORD }, accessCookie(session));
    expect(setup.status).toBe(200);
    const secret = (setup.body as { secret: string }).secret;
    return client().post('/account/mfa/enable', { currentPassword: STRONG_PASSWORD, code: await generate({ secret }) }, accessCookie(session));
  }

  it('VE31 answers a buyer on an admin route with FORBIDDEN, not MFA_REQUIRED, and records the denial', async () => {
    const buyer = await signedIn('BUYER');
    const response = await client().get('/e2e-roles/admin', accessCookie(buyer.session));
    expect(response.status).toBe(403);
    expect(errorOf(response).code).toBe('FORBIDDEN');
    expect(await denials(buyer.id)).toEqual([{ reason: 'role', route: 'GET /api/v1/e2e-roles/admin', count: 1 }]);
  });

  it('VE50 writes one row per user, reason and route a minute, however often the user is refused', async () => {
    const [first, second] = [await signedIn('BUYER'), await signedIn('BUYER')];
    for (let i = 0; i < 5; i += 1) {
      expect((await client().get('/e2e-roles/admin', accessCookie(first.session))).status).toBe(403);
    }
    expect((await client().get('/e2e-roles/admin', accessCookie(second.session))).status).toBe(403);
    expect(await denials(first.id)).toHaveLength(1);
    expect(await denials(second.id)).toHaveLength(1);
    await app.get(SecurityEventsService).flush(true);
    expect((await denials(first.id)).map((details) => (details as { count: number }).count)).toEqual([1, 5]);
  });

  it('VE50 keeps every route in the log when one user tries several in a minute', async () => {
    const user = await signedIn('BUYER');
    await client().get('/admin/users', accessCookie(user.session));
    await client().get('/admin/security-events', accessCookie(user.session));
    expect((await denials(user.id)).map((details) => (details as { route: string }).route)).toEqual([
      'GET /api/v1/admin/users',
      'GET /api/v1/admin/security-events',
    ]);
  });

  it('VE31 denies a route without declared roles to every role', async () => {
    for (const role of ALL_ROLES) {
      const user = await signedIn(role);
      const response = await client().get('/e2e-roles/undeclared', accessCookie(user.session));
      expect({ role, status: response.status, code: errorOf(response).code }).toEqual({ role, status: 403, code: 'FORBIDDEN' });
      expect(await denials(user.id)).toEqual([{ reason: 'roles_missing', route: 'GET /api/v1/e2e-roles/undeclared', count: 1 }]);
    }
  });

  it('VE31 lets an admin without MFA reach only the D34 exemptions until enable upgrades the same session', async () => {
    const admin = await signedIn('ADMIN');
    for (const path of ['/e2e-roles/admin', '/e2e-roles/any']) {
      const response = await client().get(path, accessCookie(admin.session));
      expect({ path, status: response.status, code: errorOf(response).code }).toEqual({ path, status: 403, code: 'MFA_REQUIRED' });
    }
    const profile = await client().patch('/account/profile', { displayName: 'Admin Renamed' }, accessCookie(admin.session));
    expect(profile.status).toBe(403);
    expect(errorOf(profile).code).toBe('MFA_REQUIRED');
    const disable = await client().post('/account/mfa/disable', { currentPassword: STRONG_PASSWORD, code: '123456' }, accessCookie(admin.session));
    expect(disable.status).toBe(403);
    expect(errorOf(disable).code).toBe('MFA_REQUIRED');
    expect((await client().get('/auth/me', accessCookie(admin.session))).status).toBe(200);
    await app.get(SecurityEventsService).flush(true);
    expect(await denials(admin.id)).toEqual(
      ['GET /api/v1/e2e-roles/admin', 'GET /api/v1/e2e-roles/any', 'PATCH /api/v1/account/profile', 'POST /api/v1/account/mfa/disable'].map(
        (route) => ({ reason: 'mfa_required', route, count: 1 }),
      ),
    );

    expect((await enableMfa(admin.session)).status).toBe(200);
    expect((await client().get('/e2e-roles/admin', accessCookie(admin.session))).status).toBe(200);
    expect((await client().get('/e2e-roles/any', accessCookie(admin.session))).status).toBe(200);
  });

  it('VE31 closes /admin/users to buyers with FORBIDDEN and to admins without MFA with MFA_REQUIRED', async () => {
    const buyer = await signedIn('BUYER');
    const admin = await signedIn('ADMIN');
    const asBuyer = await client().get('/admin/users', accessCookie(buyer.session));
    expect({ status: asBuyer.status, code: errorOf(asBuyer).code }).toEqual({ status: 403, code: 'FORBIDDEN' });
    const asAdmin = await client().get('/admin/users', accessCookie(admin.session));
    expect({ status: asAdmin.status, code: errorOf(asAdmin).code }).toEqual({ status: 403, code: 'MFA_REQUIRED' });
    expect((await enableMfa(admin.session)).status).toBe(200);
    expect((await client().get('/admin/users', accessCookie(admin.session))).status).toBe(200);
  });

  it('VE31 lets an admin without MFA sign out', async () => {
    const admin = await signedIn('ADMIN');
    const response = await client().post('/auth/logout', undefined, accessCookie(admin.session));
    expect(response.status).toBe(204);
    expect(await denials(admin.id)).toEqual([]);
  });

  it('VE31 lets a buyer and a breeder use routes open to every role', async () => {
    for (const role of ['BUYER', 'BREEDER'] as const) {
      const user = await signedIn(role);
      expect((await client().get('/e2e-roles/any', accessCookie(user.session))).status).toBe(200);
    }
  });
});
