import { createHash, randomBytes, randomInt } from 'node:crypto';
import fs from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash } from 'argon2';
import { ARGON2_OPTIONS } from '../src/auth/auth.constants.js';
import { PasswordsService } from '../src/auth/passwords.service.js';
import { RESPONSE_FLOOR_MS } from '../src/common/http/response-floor.js';
import { MailService } from '../src/mail/mail.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { type SecurityEventInput, SecurityEventsService } from '../src/security-events/security-events.service.js';
import {
  accessCookie,
  Client,
  cookiesOf,
  createUser,
  eventsOf,
  login,
  MailCatcher,
  refreshCookie,
  sessionCookiesOf,
  STRONG_PASSWORD,
  uniqueEmail,
} from './auth-helpers.js';
import { createApp, errorOf, TEST_ORIGIN } from './create-app.js';

describe('Authentication', () => {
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

  async function issueToken(userId: string, purpose: 'RESET_PASSWORD' | 'VERIFY_EMAIL'): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await prisma.emailToken.create({
      data: { userId, purpose, tokenHash: createHash('sha256').update(token).digest(), expiresAt: new Date(Date.now() + 60_000) },
    });
    return token;
  }

  async function registerPending(email = uniqueEmail(), password = STRONG_PASSWORD): Promise<{ email: string; token: string }> {
    const response = await client().post('/auth/register', { email, displayName: 'Jan Kowalski', password });
    expect(response.status).toBe(202);
    return { email, token: await mails.tokenFor(email) };
  }

  describe('registration and email verification', () => {
    it('V13 answers registration of a new and an existing email identically and mails only the address owner', async () => {
      const email = uniqueEmail();
      const body = { email, displayName: 'Jan Kowalski', password: STRONG_PASSWORD };
      const first = await client().post('/auth/register', body);
      const second = await client().post('/auth/register', { ...body, password: 'another long passphrase' });
      expect(first.status).toBe(202);
      expect(second.status).toBe(202);
      expect(second.body).toStrictEqual(first.body);
      const sent = await mails.sent();
      expect(sent.map((mail) => [mail.to, mail.subject])).toEqual([
        [email, 'Confirm your GolabEx email address'],
        [email, 'Someone tried to create a GolabEx account with your email'],
      ]);
    });

    it('V16 rejects a weak password before touching the database', async () => {
      const email = uniqueEmail();
      const response = await client().post('/auth/register', {
        email,
        displayName: 'Jan Kowalski',
        password: 'Xq7!pZ',
      });
      expect(response.status).toBe(400);
      expect(errorOf(response).fields).toEqual([{ field: 'password', code: 'passwordTooShort' }]);
      expect(await prisma.user.count({ where: { email } })).toBe(0);
    });

    it('V18 stores only the token hash, accepts the token once and activates the account', async () => {
      const { email, token } = await registerPending();
      const user = await prisma.user.findUniqueOrThrow({ where: { email }, include: { emailTokens: true } });
      expect(user.status).toBe('PENDING_VERIFICATION');
      expect(Buffer.from(user.emailTokens[0]?.tokenHash ?? []).toString('hex')).toBe(
        createHash('sha256').update(token).digest('hex'),
      );

      expect((await client().post('/auth/verify-email', { token })).status).toBe(204);
      const second = await client().post('/auth/verify-email', { token });
      expect(second.status).toBe(400);
      expect(errorOf(second).code).toBe('INVALID_TOKEN');

      expect((await prisma.user.findUniqueOrThrow({ where: { email } })).status).toBe('ACTIVE');
      expect((await eventsOf(app, { userId: user.id })).map((event) => event.type)).toEqual([
        'REGISTER',
        'EMAIL_VERIFIED',
      ]);
    });

    it('V18 rejects an expired verification token', async () => {
      const { email, token } = await registerPending();
      await prisma.emailToken.updateMany({ where: { user: { email } }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await client().post('/auth/verify-email', { token })).status).toBe(400);
    });

    it('R3 rejects the verification token of a blocked account and changes nothing', async () => {
      const { email, token } = await registerPending();
      await prisma.user.update({ where: { email }, data: { status: 'BLOCKED' } });
      const response = await client().post('/auth/verify-email', { token });
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('INVALID_TOKEN');
      const user = await prisma.user.findUniqueOrThrow({ where: { email }, include: { emailTokens: true } });
      expect(user.status).toBe('BLOCKED');
      expect(user.emailTokens[0]?.usedAt).toBeNull();
    });

    it('VE03 accepts one verification token exactly once under parallel use', async () => {
      const { token } = await registerPending();
      const statuses = await Promise.all([0, 1, 2].map(() => client().post('/auth/verify-email', { token })));
      expect(statuses.map((response) => response.status).sort()).toEqual([204, 400, 400]);
    });

    it('resends verification only for a pending account and answers 202 either way', async () => {
      const { email } = await registerPending();
      const active = await createUser(app);
      const pendingResponse = await client().post('/auth/resend-verification', { email });
      const activeResponse = await client().post('/auth/resend-verification', { email: active.email });
      expect(pendingResponse.status).toBe(202);
      expect(activeResponse.body).toStrictEqual(pendingResponse.body);
      const sent = await mails.sent();
      expect(sent.filter((mail) => mail.to === email)).toHaveLength(2);
      expect(sent.filter((mail) => mail.to === active.email)).toHaveLength(0);
    });

    it('A3 rolls back the user and sends no email when the REGISTER event cannot be written', async () => {
      const events = app.get(SecurityEventsService);
      const record = events.record.bind(events);
      jest.spyOn(events, 'record').mockImplementation((input: SecurityEventInput, writer) =>
        input.type === 'REGISTER' ? Promise.reject(new Error('event store down')) : record(input, writer),
      );
      const email = uniqueEmail();
      const response = await client().post('/auth/register', { email, displayName: 'Jan Kowalski', password: STRONG_PASSWORD });
      expect(response.status).toBe(500);
      expect(await prisma.user.count({ where: { email } })).toBe(0);
      expect(await mails.sent()).toEqual([]);
    });
  });

  describe('login and session', () => {
    it('V06 sets HttpOnly, Secure, SameSite=Strict cookies with prefixes and a narrow refresh path', async () => {
      const user = await createUser(app);
      const response = await client().post('/auth/login', { email: user.email, password: STRONG_PASSWORD });
      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({ mfaRequired: false });
      const cookies = cookiesOf(response);
      const access = cookies.get('__Host-gx_access')?.attributes ?? '';
      const refresh = cookies.get('__Secure-gx_refresh')?.attributes ?? '';
      for (const attributes of [access, refresh]) {
        expect(attributes).toContain('HttpOnly');
        expect(attributes).toContain('Secure');
        expect(attributes).toContain('SameSite=Strict');
      }
      expect(access).toContain('Path=/;');
      expect(access).toContain('Max-Age=900');
      expect(refresh).toContain('Path=/api/v1/auth');
      expect(response.headers['set-cookie']?.toString()).not.toContain('Domain=');
    });

    it('returns the current user from GET /auth/me', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await client().get('/auth/me', accessCookie(session));
      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({
        id: user.id,
        email: user.email,
        displayName: 'Test Breeder',
        role: 'BUYER',
        mfaEnabled: false,
        mfaSession: false,
      });
      expect((await eventsOf(app, { userId: user.id })).map((event) => event.type)).toEqual(['LOGIN_SUCCESS']);
    });

    it('V13 answers an unknown email and a wrong password identically', async () => {
      const user = await createUser(app);
      const unknown = await client().post('/auth/login', { email: uniqueEmail(), password: STRONG_PASSWORD });
      const wrong = await client().post('/auth/login', { email: user.email, password: 'wrong long passphrase' });
      expect(unknown.status).toBe(401);
      expect(wrong.status).toBe(401);
      expect(errorOf(unknown).code).toBe('INVALID_CREDENTIALS');
      expect(errorOf(wrong).message).toBe(errorOf(unknown).message);
    });

    it('V13 does not reveal through register and login whether the address had an account', async () => {
      const taken = await createUser(app, 'ACTIVE', 'the password only its owner knows');
      const free = uniqueEmail();
      const answers = [];
      for (const email of [taken.email, free]) {
        const registered = await client().post('/auth/register', { email, password: STRONG_PASSWORD, displayName: 'Probe' });
        const signedIn = await client().post('/auth/login', { email, password: STRONG_PASSWORD });
        const { code, message } = errorOf(signedIn);
        answers.push({ register: [registered.status, registered.body as unknown], login: [signedIn.status, code, message] });
      }
      expect(answers[0]).toEqual(answers[1]);
      expect(answers[1]?.login.slice(0, 2)).toEqual([401, 'INVALID_CREDENTIALS']);
      const pending = await prisma.user.findUniqueOrThrow({ where: { email: free } });
      expect((await eventsOf(app, { userId: pending.id, type: 'LOGIN_FAILED' })).map(({ details }) => details)).toEqual([{ reason: 'pending' }]);
    });

    it('V14 holds a failed login, a registration and both email requests until the response floor', async () => {
      const requests: [string, object][] = [
        ['/auth/login', { email: uniqueEmail(), password: STRONG_PASSWORD }],
        ['/auth/register', { email: uniqueEmail(), password: STRONG_PASSWORD, displayName: 'Probe' }],
        ['/auth/forgot-password', { email: uniqueEmail() }],
        ['/auth/resend-verification', { email: uniqueEmail() }],
      ];
      for (const [path, body] of requests) {
        const startedAt = performance.now();
        await client().post(path, body);
        expect(performance.now() - startedAt).toBeGreaterThanOrEqual(RESPONSE_FLOOR_MS - 5);
      }
    });

    it.each([
      ['the password was reset', { passwordHash: 'changed' }],
      ['the account was blocked', { status: 'BLOCKED' as const }],
      ['two-factor authentication was enabled', { mfaEnabled: true }],
    ])('VE46 opens no session when %s while the password was being checked', async (_name, change) => {
      const user = await createUser(app);
      const passwords = app.get(PasswordsService);
      const verify = passwords.verify.bind(passwords);
      const spy = jest.spyOn(passwords, 'verify').mockImplementationOnce(async (hash, password) => {
        const valid = await verify(hash, password);
        await prisma.user.update({ where: { id: user.id }, data: change });
        return valid;
      });
      const response = await client().post('/auth/login', { email: user.email, password: STRONG_PASSWORD });
      spy.mockRestore();
      expect({ status: response.status, code: errorOf(response).code }).toEqual({ status: 401, code: 'INVALID_CREDENTIALS' });
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    });

    it('VE45 keeps the delivered reset link working when a stranger keeps asking for new ones', async () => {
      const user = await createUser(app);
      await client().post('/auth/forgot-password', { email: user.email });
      const delivered = await mails.tokenFor(user.email);
      for (let i = 0; i < 4; i += 1) {
        expect((await client().post('/auth/forgot-password', { email: user.email })).status).toBe(202);
      }
      const newPassword = 'another racing pigeon over Gdansk';
      expect((await client().post('/auth/reset-password', { token: delivered, newPassword })).status).toBe(204);
      expect(await prisma.emailToken.count({ where: { userId: user.id, usedAt: null } })).toBe(0);
    });

    it('VE45 keeps every delivered verification link working until one is used', async () => {
      const email = uniqueEmail();
      await client().post('/auth/register', { email, password: STRONG_PASSWORD, displayName: 'Probe' });
      const first = await mails.tokenFor(email);
      await client().post('/auth/resend-verification', { email });
      const second = await mails.tokenFor(email);
      expect((await client().post('/auth/verify-email', { token: first })).status).toBe(204);
      expect(errorOf(await client().post('/auth/verify-email', { token: second })).code).toBe('INVALID_TOKEN');
    });

    it('VE45 accepts one of two reset links used at the same moment and never fails with a deadlock', async () => {
      const user = await createUser(app);
      for (let round = 0; round < 3; round += 1) {
        const tokens: string[] = [];
        for (let i = 0; i < 2; i += 1) {
          tokens.push(await issueToken(user.id, 'RESET_PASSWORD'));
        }
        const responses = await Promise.all(
          tokens.map((token, i) => client().post('/auth/reset-password', { token, newPassword: `racing pigeon number ${round}${i} over Gdansk` })),
        );
        expect(responses.map(({ status }) => status).sort()).toEqual([204, 400]);
      }
    });

    it('VE45 accepts one of two verification links used at the same moment', async () => {
      const user = await createUser(app, 'PENDING_VERIFICATION');
      for (let round = 0; round < 5; round += 1) {
        const tokens = [await issueToken(user.id, 'VERIFY_EMAIL'), await issueToken(user.id, 'VERIFY_EMAIL')];
        const responses = await Promise.all(tokens.map((token) => client().post('/auth/verify-email', { token })));
        expect(responses.map(({ status }) => status).sort()).toEqual([204, 400]);
      }
    });

    it('VE47 counts a reset of an unconfirmed account as a registration email', async () => {
      const send = jest.spyOn(app.get(MailService), 'send');
      const pools: unknown[] = [];
      for (const status of ['PENDING_VERIFICATION', 'ACTIVE'] as const) {
        const user = await createUser(app, status);
        await client().post('/auth/forgot-password', { email: user.email });
        await mails.tokenFor(user.email);
        pools.push(send.mock.calls.find(([message]) => message.to === user.email)?.[0].budgetPool);
      }
      expect(pools).toEqual(['bulk', 'recovery']);
    });

    it('VE46 does not restore an old password when it changes while the hash is being upgraded', async () => {
      const user = await createUser(app);
      const weak = await hash(STRONG_PASSWORD, { ...ARGON2_OPTIONS, memoryCost: 8192 });
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: weak, mfaEnabled: true } });
      const passwords = app.get(PasswordsService);
      const compute = passwords.hash.bind(passwords);
      const spy = jest.spyOn(passwords, 'hash').mockImplementationOnce(async (password) => {
        await prisma.user.update({ where: { id: user.id }, data: { passwordHash: 'changed-meanwhile' } });
        return compute(password);
      });
      expect((await client().post('/auth/login', { email: user.email, password: STRONG_PASSWORD })).status).toBe(200);
      expect(spy).toHaveBeenCalledTimes(1);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe('changed-meanwhile');
    });

    it('VE49 counts two addresses of one IPv6 network as one client', async () => {
      const network = `2001:db8:${randomInt(0xffff).toString(16)}:1`;
      const attempt = (host: string) =>
        new Client(app, `${network}::${host}`).post('/auth/login', { email: uniqueEmail(), password: STRONG_PASSWORD });
      for (let i = 0; i < 5; i += 1) {
        expect((await attempt('1')).status).toBe(401);
      }
      expect((await attempt('2')).status).toBe(429);
    });

    it('V15 answers the sixth login attempt from one IP within a minute with 429', async () => {
      const sameIp = client();
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 6; attempt += 1) {
        statuses.push((await sameIp.post('/auth/login', { email: uniqueEmail(), password: STRONG_PASSWORD })).status);
      }
      expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
    });

    it('V15 locks the account after five wrong passwords even when the client IP changes', async () => {
      const user = await createUser(app);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await client().post('/auth/login', { email: user.email, password: `wrong passphrase ${attempt}` })).status).toBe(401);
      }
      const correct = await client().post('/auth/login', { email: user.email, password: STRONG_PASSWORD });
      expect(correct.status).toBe(401);
      expect(errorOf(correct).code).toBe('INVALID_CREDENTIALS');
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(stored.lockedUntil?.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
      const types = (await eventsOf(app, { userId: user.id })).map((event) => event.type);
      expect(types.filter((type) => type === 'LOGIN_FAILED')).toHaveLength(5);
      expect(types).toContain('ACCOUNT_LOCKED');
      expect(types.at(-1)).toBe('LOGIN_LOCKED');
      expect((await mails.sent()).filter((mail) => mail.to === user.email).map((mail) => mail.subject)).toEqual([
        'Your GolabEx account is temporarily locked',
      ]);
    });

    it('VE04 locks the account when five wrong passwords arrive in parallel', async () => {
      const user = await createUser(app);
      const responses = await Promise.all(
        [0, 1, 2, 3, 4].map((attempt) => client().post('/auth/login', { email: user.email, password: `wrong passphrase ${attempt}` })),
      );
      expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401]);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).lockedUntil).not.toBeNull();
      expect(await eventsOf(app, { userId: user.id, type: 'ACCOUNT_LOCKED' })).toHaveLength(1);
    });

    it('VE30 evaluates at most five passwords when twenty wrong ones arrive in parallel', async () => {
      const user = await createUser(app);
      const responses = await Promise.all(
        Array.from({ length: 20 }, (_, attempt) =>
          client().post('/auth/login', { email: user.email, password: `wrong passphrase ${attempt}` }),
        ),
      );
      expect(responses.every((response) => response.status === 401)).toBe(true);
      expect(await eventsOf(app, { userId: user.id, type: 'LOGIN_FAILED' })).toHaveLength(5);
      expect(await eventsOf(app, { userId: user.id, type: 'LOGIN_LOCKED' })).toHaveLength(15);
      expect(await eventsOf(app, { userId: user.id, type: 'ACCOUNT_LOCKED' })).toHaveLength(1);
    });

    it('VE04 keeps the owner signed in when strangers lock the account through login', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await client().post('/auth/login', { email: user.email, password: `wrong passphrase ${attempt}` });
      }
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).lockedUntil).not.toBeNull();
      expect(await prisma.session.count({ where: { userId: user.id, revokedAt: { not: null } } })).toBe(0);
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(200);
    });

    it('VE04 does not count failures older than the 15-minute window', async () => {
      const user = await createUser(app);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await client().post('/auth/login', { email: user.email, password: `wrong passphrase ${attempt}` });
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginWindowStart: new Date(Date.now() - 16 * 60_000) },
      });
      await client().post('/auth/login', { email: user.email, password: 'wrong passphrase 5' });
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(stored.lockedUntil).toBeNull();
      expect(stored.failedLoginCount).toBe(1);
    });

    it('C1 creates no session when the LOGIN_SUCCESS event cannot be written', async () => {
      const user = await createUser(app);
      const events = app.get(SecurityEventsService);
      const record = events.record.bind(events);
      jest.spyOn(events, 'record').mockImplementation((input: SecurityEventInput, writer) =>
        input.type === 'LOGIN_SUCCESS' ? Promise.reject(new Error('event store down')) : record(input, writer),
      );
      const response = await client().post('/auth/login', { email: user.email, password: STRONG_PASSWORD });
      expect(response.status).toBe(500);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    });

    it('V08 rejects the next request after the account is blocked in the database', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(200);
      await prisma.user.update({ where: { id: user.id }, data: { status: 'BLOCKED' } });
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(401);
      expect((await client().post('/auth/refresh', undefined, refreshCookie(session.refresh))).status).toBe(401);
    });

    it('logs out by revoking the session and clearing both cookies', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const response = await client().post('/auth/logout', undefined, accessCookie(session));
      expect(response.status).toBe(204);
      const cleared = cookiesOf(response);
      expect(cleared.get('__Host-gx_access')?.value).toBe('');
      expect(cleared.get('__Secure-gx_refresh')?.value).toBe('');
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(401);
      expect((await client().post('/auth/refresh', undefined, refreshCookie(session.refresh))).status).toBe(401);
      expect((await eventsOf(app, { userId: user.id })).map((event) => event.type)).toEqual(['LOGIN_SUCCESS', 'LOGOUT']);
    });
  });

  describe('access token verification', () => {
    async function sessionClaims() {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const jwt = app.get(JwtService);
      return { jwt, claims: jwt.decode<{ sub: string; sid: string }>(session.access) };
    }

    function unsigned(claims: object): string {
      const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
      return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ ...claims, iss: 'golabex', aud: 'golabex-api' })}.`;
    }

    it('V07 rejects tokens with a foreign secret, no algorithm, a wrong audience or an expired lifetime', async () => {
      const { jwt, claims } = await sessionClaims();
      const payload = { sub: claims.sub, sid: claims.sid };
      const forged = [
        jwt.sign(payload, { secret: 'f'.repeat(64) }),
        unsigned(payload),
        jwt.sign(payload, { audience: 'golabex-mfa' }),
        jwt.sign(payload, { expiresIn: -10 }),
        jwt.sign(payload, { algorithm: 'HS512' }),
      ];
      for (const token of forged) {
        const response = await client().get('/auth/me', { '__Host-gx_access': token });
        expect(response.status).toBe(401);
        expect(errorOf(response).code).toBe('UNAUTHENTICATED');
      }
    });

    it('V07 records ACCESS_DENIED for a bad signature but not for an expired token', async () => {
      const { jwt, claims } = await sessionClaims();
      const payload = { sub: claims.sub, sid: claims.sid };
      const forger = client();
      const late = client();
      await forger.get('/auth/me', { '__Host-gx_access': jwt.sign(payload, { secret: 'f'.repeat(64) }) });
      await late.get('/auth/me', { '__Host-gx_access': jwt.sign(payload, { expiresIn: -10 }) });
      expect(await eventsOf(app, { ip: forger.ip, type: 'ACCESS_DENIED' })).toHaveLength(1);
      expect(await eventsOf(app, { ip: late.ip })).toHaveLength(0);
    });

    it('V07 rejects a correctly signed token whose session belongs to someone else', async () => {
      const { jwt, claims } = await sessionClaims();
      const other = await createUser(app);
      const token = jwt.sign({ sub: other.id, sid: claims.sid });
      expect((await client().get('/auth/me', { '__Host-gx_access': token })).status).toBe(401);
    });
  });

  describe('refresh token rotation', () => {
    async function rotate(token: string): Promise<string> {
      const response = await client().post('/auth/refresh', undefined, refreshCookie(token));
      expect(response.status).toBe(204);
      return cookiesOf(response).get('__Secure-gx_refresh')?.value ?? '';
    }

    it('V09 rotates the refresh token and revokes the session with a HIGH event when an old token returns after its successor was used', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const second = await rotate(session.refresh);
      const third = await rotate(second);
      expect(new Set([session.refresh, second, third]).size).toBe(3);

      const reuse = await client().post('/auth/refresh', undefined, refreshCookie(session.refresh));
      expect(reuse.status).toBe(401);
      expect(cookiesOf(reuse).get('__Secure-gx_refresh')?.value).toBe('');
      expect((await client().post('/auth/refresh', undefined, refreshCookie(third))).status).toBe(401);
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(401);
      const [reuseEvent] = await eventsOf(app, { userId: user.id, type: 'REFRESH_TOKEN_REUSE' });
      expect(reuseEvent?.severity).toBe('HIGH');
      expect((await prisma.session.findFirstOrThrow({ where: { userId: user.id } })).revokedReason).toBe('refresh_reuse');
    });

    it('VE20 records a WARN when the successor of the reused token was never used', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const successor = await rotate(session.refresh);
      expect((await client().post('/auth/refresh', undefined, refreshCookie(session.refresh))).status).toBe(401);
      expect((await client().post('/auth/refresh', undefined, refreshCookie(successor))).status).toBe(401);
      const [event] = await eventsOf(app, { userId: user.id, type: 'REFRESH_TOKEN_REUSE_UNCONFIRMED' });
      expect(event?.severity).toBe('WARN');
      expect(await eventsOf(app, { userId: user.id, type: 'REFRESH_TOKEN_REUSE' })).toHaveLength(0);
    });

    it('VE03 lets exactly one of two parallel refreshes with the same token succeed', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const responses = await Promise.all([0, 1].map(() => client().post('/auth/refresh', undefined, refreshCookie(session.refresh))));
      expect(responses.map((response) => response.status).sort()).toEqual([204, 401]);
    });

    it('rejects a refresh without the cookie or with an unknown token', async () => {
      expect((await client().post('/auth/refresh')).status).toBe(401);
      expect((await client().post('/auth/refresh', undefined, refreshCookie('x'.repeat(43)))).status).toBe(401);
    });
  });

  describe('password reset', () => {
    async function requestReset(email: string): Promise<string> {
      expect((await client().post('/auth/forgot-password', { email })).status).toBe(202);
      return mails.tokenFor(email);
    }

    it('V10 resets the password once, revokes every session and mails a confirmation', async () => {
      const user = await createUser(app);
      const session = await login(app, user.email);
      const token = await requestReset(user.email);
      const newPassword = 'a brand new racing passphrase';

      expect((await client().post('/auth/reset-password', { token, newPassword })).status).toBe(204);
      expect((await client().post('/auth/reset-password', { token, newPassword })).status).toBe(400);
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(401);
      expect((await client().post('/auth/login', { email: user.email, password: STRONG_PASSWORD })).status).toBe(401);
      expect((await client().post('/auth/login', { email: user.email, password: newPassword })).status).toBe(200);
      const types = (await eventsOf(app, { userId: user.id })).map((event) => event.type);
      expect(types).toEqual(expect.arrayContaining(['PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET']));
      expect((await mails.sent()).map((mail) => mail.subject)).toContain('Your GolabEx password was changed');
    });

    it('V13 answers forgot-password identically for existing and unknown addresses', async () => {
      const user = await createUser(app);
      const known = await client().post('/auth/forgot-password', { email: user.email });
      const unknown = await client().post('/auth/forgot-password', { email: uniqueEmail() });
      expect(known.status).toBe(202);
      expect(unknown.body).toStrictEqual(known.body);
    });

    it('V19 builds the reset link from APP_ORIGIN even when the Host header is forged', async () => {
      const user = await createUser(app);
      await new Client(app).post('/auth/forgot-password', { email: user.email }).set('Host', 'evil.example');
      const [mail] = await mails.sent();
      expect(mail?.text).toContain(`${TEST_ORIGIN}/reset-password#token=`);
      expect(mail?.text).not.toContain('evil.example');
    });

    it('VE11 lets the address owner take back a pending account registered by someone else', async () => {
      const attackerPassword = 'attacker chosen passphrase';
      const { email } = await registerPending(uniqueEmail(), attackerPassword);
      const token = await requestReset(email);
      const ownerPassword = 'the real owner passphrase';
      expect((await client().post('/auth/reset-password', { token, newPassword: ownerPassword })).status).toBe(204);
      expect((await client().post('/auth/login', { email, password: attackerPassword })).status).toBe(401);
      expect((await client().post('/auth/login', { email, password: ownerPassword })).status).toBe(200);
      expect((await prisma.user.findUniqueOrThrow({ where: { email } })).emailVerifiedAt).not.toBeNull();
    });

    it('R3 rejects the reset token of a blocked account and keeps the password', async () => {
      const user = await createUser(app);
      const token = await requestReset(user.email);
      const before = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      await prisma.user.update({ where: { id: user.id }, data: { status: 'BLOCKED' } });
      const response = await client().post('/auth/reset-password', { token, newPassword: 'a brand new racing passphrase' });
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('INVALID_TOKEN');
      const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(after.passwordHash).toBe(before.passwordHash);
      expect(after.status).toBe('BLOCKED');
    });

    it('VE03 accepts one reset token exactly once under parallel use', async () => {
      const user = await createUser(app);
      const token = await requestReset(user.email);
      const responses = await Promise.all(
        [0, 1, 2].map((attempt) =>
          client().post('/auth/reset-password', { token, newPassword: `parallel new passphrase ${attempt}` }),
        ),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([204, 400, 400]);
    });

    it('V16 checks the new password against the policy without consuming the token', async () => {
      const user = await createUser(app);
      const token = await requestReset(user.email);
      const response = await client().post('/auth/reset-password', { token, newPassword: 'Xq7!pZ' });
      expect(response.status).toBe(400);
      expect(errorOf(response).fields).toEqual([{ field: 'newPassword', code: 'passwordTooShort' }]);
      expect((await client().post('/auth/reset-password', { token, newPassword: 'a brand new racing passphrase' })).status).toBe(204);
    });
  });

  it('V35 never writes passwords, email links or session tokens to the logs', async () => {
    const canary = `canary passphrase ${Date.now()}`;
    const written: string[] = [];
    const capture = (chunk: unknown) => {
      written.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString());
    };
    const writeSync = fs.writeSync.bind(fs);
    const write = fs.write.bind(fs);
    jest.spyOn(fs, 'writeSync').mockImplementation(((fd: number, data: unknown, ...rest: unknown[]) => {
      capture(data);
      return (writeSync as (...args: unknown[]) => number)(fd, data, ...rest);
    }));
    jest.spyOn(fs, 'write').mockImplementation(((fd: number, data: unknown, ...rest: unknown[]) => {
      capture(data);
      (write as (...args: unknown[]) => void)(fd, data, ...rest);
    }));
    const email = uniqueEmail();
    await client().post('/auth/register', { email, displayName: 'Jan Kowalski', password: canary });
    await client().post('/auth/login', { email, password: canary });
    await client().post('/auth/login', { email, password: `${canary} wrong` });
    const links = [await mails.tokenFor(email)];
    await client().post('/auth/verify-email', { token: links[0] });
    const session = sessionCookiesOf(await client().post('/auth/login', { email, password: canary }));
    await client().get(`/auth/me?token=${links[0]}`, accessCookie(session));
    await client().post('/auth/forgot-password', { email });
    links.push(await mails.tokenFor(email));
    await client().post('/auth/reset-password', { token: links[1], newPassword: `${canary} next` });
    const log = written.join('\n');
    expect(log).toContain('/auth/reset-password');
    expect(new Set(links).size).toBe(2);
    for (const secret of ['canary passphrase', ...links, session.access, session.refresh]) {
      expect(secret.length).toBeGreaterThan(10);
      expect(log).not.toContain(secret);
    }
  });

  it('V12 sends no CORS headers to a foreign origin', async () => {
    const response = await client().get('/health').set('Origin', 'https://evil.example');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  });
});
