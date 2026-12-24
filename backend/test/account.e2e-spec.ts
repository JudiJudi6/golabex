import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { accessCookie, Client, createUser, eventsOf, login, MailCatcher, STRONG_PASSWORD } from './auth-helpers.js';
import { createApp, errorOf } from './create-app.js';

const NEW_PASSWORD = 'grey homing pigeon above Gdansk';

describe('Account', () => {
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

  const changePassword = (cookies: Record<string, string>, currentPassword: string, newPassword: string, from = client()) =>
    from.post('/account/password', { currentPassword, newPassword }, cookies);

  const loginStatus = async (email: string, password: string) =>
    (await client().post('/auth/login', { email, password })).status;

  describe('PATCH /account/profile', () => {
    it('V04 updates the display name and answers with the /me shape', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await client().patch('/account/profile', { displayName: 'Racing Loft 7' }, accessCookie(session));
      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({
        id: user.id,
        email: user.email,
        displayName: 'Racing Loft 7',
        role: 'BUYER',
        mfaEnabled: false,
        mfaSession: false,
      });
    });

    it('V04 rejects extra fields so the role cannot be set through the profile', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await client().patch('/account/profile', { displayName: 'Racing Loft 7', role: 'ADMIN' }, accessCookie(session));
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { role: true, displayName: true } });
      expect(stored).toEqual({ role: 'BUYER', displayName: 'Test Breeder' });
    });

    it.each(['ab', '<script>alert(1)</script>', 'x'.repeat(41)])('V04 rejects the display name %s', async (displayName) => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await client().patch('/account/profile', { displayName }, accessCookie(session));
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
    });

    it.each(['   ', '\t\t\t'])('VX17 rejects a blank display name %j', async (displayName) => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await client().patch('/account/profile', { displayName }, accessCookie(session));
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
    });

    it('VX17 stores the display name without surrounding spaces', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await client().patch('/account/profile', { displayName: '  Racing Loft 7  ' }, accessCookie(session));
      expect(response.body).toMatchObject({ displayName: 'Racing Loft 7' });
    });

    it('VX17 rejects a blank display name at registration', async () => {
      const response = await client().post('/auth/register', {
        email: 'blank-name@example.test',
        displayName: '     ',
        password: STRONG_PASSWORD,
      });
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
      expect(await prisma.user.count({ where: { email: 'blank-name@example.test' } })).toBe(0);
    });
  });

  describe('POST /account/password', () => {
    it('VE34 keeps the current session, signs out the others and retires the old password', async () => {
      const user = await createUser(app);
      const current = await login(app, user.email);
      const other = await login(app, user.email);
      const response = await changePassword(accessCookie(current), STRONG_PASSWORD, NEW_PASSWORD);
      expect(response.status).toBe(204);
      expect((await client().get('/auth/me', accessCookie(current))).status).toBe(200);
      expect((await client().get('/auth/me', accessCookie(other))).status).toBe(401);
      expect(await loginStatus(user.email, STRONG_PASSWORD)).toBe(401);
      expect(await loginStatus(user.email, NEW_PASSWORD)).toBe(200);
      expect(await eventsOf(app, { userId: user.id, type: 'PASSWORD_CHANGED' })).toHaveLength(1);
      const mail = (await mails.sent()).find((sent) => sent.to === user.email);
      expect(mail?.text).toContain('other sessions were signed out');
    });

    it('VE34 counts a wrong current password toward the lockout and the fifth one signs out every session', async () => {
      const user = await createUser(app);
      const current = await login(app, user.email);
      const other = await login(app, user.email);
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const response = await changePassword(accessCookie(current), 'not the right password', NEW_PASSWORD);
        expect({ attempt, status: response.status, code: errorOf(response).code }).toEqual({
          attempt,
          status: 401,
          code: 'INVALID_CREDENTIALS',
        });
      }
      expect((await client().get('/auth/me', accessCookie(current))).status).toBe(401);
      expect((await client().get('/auth/me', accessCookie(other))).status).toBe(401);
      expect(await eventsOf(app, { userId: user.id, type: 'ACCOUNT_LOCKED' })).toHaveLength(1);
      expect(await loginStatus(user.email, STRONG_PASSWORD)).toBe(401);
    });

    it('VE34 rejects a weak new password and keeps the old one', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await changePassword(accessCookie(session), STRONG_PASSWORD, 'qz7-kwv');
      expect(response.status).toBe(400);
      expect(errorOf(response).fields).toEqual([{ field: 'newPassword', code: 'passwordTooShort' }]);
      expect(await loginStatus(user.email, STRONG_PASSWORD)).toBe(200);
      expect(await eventsOf(app, { userId: user.id, type: 'PASSWORD_CHANGED' })).toHaveLength(0);
    });

    it('VE34 limits password changes to 5 per minute per IP', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const from = client();
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        expect((await from.post('/account/password', {}, accessCookie(session))).status).toBe(400);
      }
      const limited = await from.post('/account/password', {}, accessCookie(session));
      expect(limited.status).toBe(429);
    });
  });
});
