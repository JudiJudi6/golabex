import type { INestApplication } from '@nestjs/common';
import { generate } from 'otplib';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  accessCookie,
  Client,
  cookiesOf,
  createUser,
  eventsOf,
  login,
  MailCatcher,
  type SessionCookies,
  sessionCookiesOf,
  STRONG_PASSWORD,
} from './auth-helpers.js';
import { createApp, errorOf } from './create-app.js';

const RECOVERY_CODE_FORMAT = /^[a-z2-7]{5}(-[a-z2-7]{5}){3}$/;
const CHALLENGE_COOKIE = '__Host-gx_mfa';

describe('MFA configuration', () => {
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

  async function signedInUser() {
    const user = await createUser(app);
    return { ...user, session: await login(app, user.email) };
  }

  async function setup(session: SessionCookies): Promise<string> {
    const response = await client().post('/account/mfa/setup', { currentPassword: STRONG_PASSWORD }, accessCookie(session));
    expect(response.status).toBe(200);
    return (response.body as { secret: string }).secret;
  }

  async function enable(session: SessionCookies): Promise<{ secret: string; enableCode: string; recoveryCodes: string[] }> {
    const secret = await setup(session);
    const enableCode = await generate({ secret });
    const response = await client().post('/account/mfa/enable', { currentPassword: STRONG_PASSWORD, code: enableCode }, accessCookie(session));
    expect(response.status).toBe(200);
    return { secret, enableCode, recoveryCodes: (response.body as { recoveryCodes: string[] }).recoveryCodes };
  }

  const nextStepCode = (secret: string) => generate({ secret, epoch: Math.floor(Date.now() / 1000) + 30 });

  const disable = (session: SessionCookies, code: string, from = client()) =>
    from.post('/account/mfa/disable', { currentPassword: STRONG_PASSWORD, code }, accessCookie(session));

  async function startLogin(email: string): Promise<string> {
    const response = await client().post('/auth/login', { email, password: STRONG_PASSWORD });
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({ mfaRequired: true });
    const challenge = cookiesOf(response).get(CHALLENGE_COOKIE)?.value;
    expect(challenge).toBeDefined();
    return challenge ?? '';
  }

  const verify = (challenge: string, code: string) =>
    client().post('/auth/mfa/verify', { code }, { [CHALLENGE_COOKIE]: challenge });

  async function mfaLogin(email: string, code: string): Promise<SessionCookies> {
    const response = await verify(await startLogin(email), code);
    expect(response.status).toBe(200);
    return sessionCookiesOf(response);
  }

  async function mfaUser() {
    const { id, email, session } = await signedInUser();
    return { id, email, session, ...(await enable(session)) };
  }

  const sessionOf = (userId: string) =>
    prisma.session.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: 'asc' } });

  describe('setup and enable', () => {
    it('VE12 rejects setup without a password, with a wrong password and when MFA is already on', async () => {
      const { session } = await signedInUser();
      expect((await client().post('/account/mfa/setup', {}, accessCookie(session))).status).toBe(400);
      const wrong = await client().post('/account/mfa/setup', { currentPassword: 'wrong passphrase' }, accessCookie(session));
      expect(wrong.status).toBe(401);
      expect(errorOf(wrong).code).toBe('INVALID_CREDENTIALS');
      await enable(session);
      const again = await client().post('/account/mfa/setup', { currentPassword: STRONG_PASSWORD }, accessCookie(session));
      expect(again.status).toBe(409);
      expect(errorOf(again).code).toBe('MFA_ALREADY_ENABLED');
    });

    it('VE12 returns a provisioning URI and QR code and stores only the encrypted pending secret', async () => {
      const { id, email, session } = await signedInUser();
      const response = await client().post('/account/mfa/setup', { currentPassword: STRONG_PASSWORD }, accessCookie(session));
      const body = response.body as { otpauthUri: string; qrDataUrl: string; secret: string };
      expect(body.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(body.otpauthUri).toBe(`otpauth://totp/GolabEx:${encodeURIComponent(email)}?secret=${body.secret}&issuer=GolabEx`);
      expect(body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
      const stored = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(stored.mfaEnabled).toBe(false);
      expect(stored.mfaSecretEnc).toBeNull();
      expect(Buffer.from(stored.mfaPendingSecretEnc ?? []).includes(body.secret)).toBe(false);
    });

    it('VE12 keeps the pending secret and leaves MFA off after a wrong enable code', async () => {
      const { id, session } = await signedInUser();
      await setup(session);
      const before = await prisma.user.findUniqueOrThrow({ where: { id } });
      const response = await client().post(
        '/account/mfa/enable',
        { currentPassword: STRONG_PASSWORD, code: '000000' },
        accessCookie(session),
      );
      expect(response.status).toBe(401);
      const after = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(after.mfaEnabled).toBe(false);
      expect(after.mfaSecretEnc).toBeNull();
      expect(Buffer.from(after.mfaPendingSecretEnc ?? []).equals(Buffer.from(before.mfaPendingSecretEnc ?? []))).toBe(true);
    });

    it('VE29 answers enable without setup with MFA_SETUP_REQUIRED', async () => {
      const { session } = await signedInUser();
      const response = await client().post(
        '/account/mfa/enable',
        { currentPassword: STRONG_PASSWORD, code: '123456' },
        accessCookie(session),
      );
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('MFA_SETUP_REQUIRED');
    });

    it('VE29 enables MFA, records the used time step, signs out other sessions and mails the owner', async () => {
      const { id, email, session } = await signedInUser();
      const other = await login(app, email);
      const stepBefore = BigInt(Math.floor(Date.now() / 30_000));
      const { recoveryCodes } = await enable(session);
      const stepAfter = BigInt(Math.floor(Date.now() / 30_000));
      expect(recoveryCodes).toHaveLength(10);
      expect(new Set(recoveryCodes).size).toBe(10);
      recoveryCodes.forEach((code) => expect(code).toMatch(RECOVERY_CODE_FORMAT));
      const stored = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(stored.mfaEnabled).toBe(true);
      expect(stored.mfaPendingSecretEnc).toBeNull();
      expect(stored.mfaLastStep).not.toBeNull();
      expect((stored.mfaLastStep ?? 0n) >= stepBefore && (stored.mfaLastStep ?? 0n) <= stepAfter).toBe(true);
      expect(await prisma.mfaRecoveryCode.count({ where: { userId: id, usedAt: null } })).toBe(10);
      expect((await client().get('/auth/me', accessCookie(other))).status).toBe(401);
      const me = await client().get('/auth/me', accessCookie(session));
      expect(me.status).toBe(200);
      expect(me.body).toMatchObject({ mfaEnabled: true, mfaSession: true });
      expect(await eventsOf(app, { userId: id, type: 'MFA_ENABLED' })).toHaveLength(1);
      expect((await mails.sent()).filter((mail) => mail.to === email).map((mail) => mail.subject)).toEqual([
        'Two-factor authentication is on',
      ]);
    });

    it('VE29 does not accept the code used by enable a second time', async () => {
      const { session } = await signedInUser();
      const secret = await setup(session);
      const code = await generate({ secret });
      expect(
        (await client().post('/account/mfa/enable', { currentPassword: STRONG_PASSWORD, code }, accessCookie(session))).status,
      ).toBe(200);
      expect((await disable(session, code)).status).toBe(401);
    });
  });

  describe('disable', () => {
    it('VE29 answers disable with MFA off with MFA_NOT_ENABLED and an admin with FORBIDDEN', async () => {
      const { session } = await signedInUser();
      const off = await disable(session, '123456');
      expect(off.status).toBe(409);
      expect(errorOf(off).code).toBe('MFA_NOT_ENABLED');
      const admin = await signedInUser();
      await enable(admin.session);
      await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
      const forbidden = await disable(admin.session, '123456');
      expect(forbidden.status).toBe(403);
      expect(errorOf(forbidden).code).toBe('FORBIDDEN');
    });

    it('VE29 disables MFA with a TOTP code, clears secrets and codes and keeps only the current session', async () => {
      const { id, email, session, secret, recoveryCodes } = await mfaUser();
      const other = await mfaLogin(email, recoveryCodes[0] ?? '');
      expect((await disable(session, await nextStepCode(secret))).status).toBe(204);
      const stored = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(stored).toMatchObject({ mfaEnabled: false, mfaSecretEnc: null, mfaPendingSecretEnc: null, mfaLastStep: null });
      expect(await prisma.mfaRecoveryCode.count({ where: { userId: id } })).toBe(0);
      expect((await client().get('/auth/me', accessCookie(other))).status).toBe(401);
      const me = await client().get('/auth/me', accessCookie(session));
      expect(me.status).toBe(200);
      expect(me.body).toMatchObject({ mfaEnabled: false, mfaSession: false });
      expect(await eventsOf(app, { userId: id, type: 'MFA_DISABLED' })).toHaveLength(1);
      expect((await mails.sent()).filter((mail) => mail.to === email).map((mail) => mail.subject)).toContain(
        'Two-factor authentication is off',
      );
    });

    it('VE28 accepts a recovery code in lower case without dashes', async () => {
      const { id, session } = await signedInUser();
      const { recoveryCodes } = await enable(session);
      const typed = (recoveryCodes[3] ?? '').replaceAll('-', '');
      expect((await disable(session, typed)).status).toBe(204);
      expect(await eventsOf(app, { userId: id, type: 'MFA_RECOVERY_CODE_USED' })).toHaveLength(1);
    });

    it("VE28 rejects another user's recovery code and old codes after MFA is enabled again", async () => {
      const owner = await signedInUser();
      const stranger = await signedInUser();
      const { recoveryCodes: strangerCodes } = await enable(stranger.session);
      const first = await enable(owner.session);
      expect((await disable(owner.session, strangerCodes[0] ?? '')).status).toBe(401);
      expect((await disable(owner.session, first.recoveryCodes[0] ?? '')).status).toBe(204);
      await enable(owner.session);
      expect((await disable(owner.session, first.recoveryCodes[1] ?? '')).status).toBe(401);
    });

    it('VE03 lets exactly one of two parallel disables with the same recovery code succeed', async () => {
      const { id, session } = await signedInUser();
      const { recoveryCodes } = await enable(session);
      const code = recoveryCodes[0] ?? '';
      const statuses = (await Promise.all([disable(session, code), disable(session, code)])).map((response) => response.status);
      expect(statuses.filter((status) => status === 204)).toHaveLength(1);
      expect(await eventsOf(app, { userId: id, type: 'MFA_DISABLED' })).toHaveLength(1);
    });

    it('VE03 lets exactly one of two parallel disables with the same TOTP code succeed', async () => {
      const { id, session } = await signedInUser();
      const { secret } = await enable(session);
      const code = await nextStepCode(secret);
      const statuses = (await Promise.all([disable(session, code), disable(session, code)])).map((response) => response.status);
      expect(statuses.filter((status) => status === 204)).toHaveLength(1);
      expect(await eventsOf(app, { userId: id, type: 'MFA_DISABLED' })).toHaveLength(1);
    });
  });

  describe('step-up lockout', () => {
    it('VE25 locks the account and revokes every session after five wrong passwords on setup', async () => {
      const { id, email, session } = await signedInUser();
      const other = await login(app, email);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const response = await client().post(
          '/account/mfa/setup',
          { currentPassword: `wrong passphrase ${attempt}` },
          accessCookie(session),
        );
        expect(response.status).toBe(401);
      }
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).lockedUntil).not.toBeNull();
      expect(await prisma.session.count({ where: { userId: id, revokedAt: null } })).toBe(0);
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(401);
      expect((await client().get('/auth/me', accessCookie(other))).status).toBe(401);
      expect(await eventsOf(app, { userId: id, type: 'ACCOUNT_LOCKED' })).toHaveLength(1);
      expect((await mails.sent()).filter((mail) => mail.to === email).map((mail) => mail.subject)).toEqual([
        'Your GolabEx account is temporarily locked',
      ]);
    });

    it('VE25 counts wrong enable codes toward the same lock', async () => {
      const { id, session } = await signedInUser();
      await setup(session);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await client().post('/account/mfa/enable', { currentPassword: STRONG_PASSWORD, code: '000000' }, accessCookie(session));
      }
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).lockedUntil).not.toBeNull();
      expect(await eventsOf(app, { userId: id, type: 'MFA_FAILED' })).toHaveLength(5);
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(401);
    });

    it('VE25 counts wrong disable codes toward the same lock', async () => {
      const { id, session } = await signedInUser();
      await enable(session);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await disable(session, 'aaaaa-bbbbb-ccccc-ddddd')).status).toBe(401);
      }
      const stored = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(stored.lockedUntil).not.toBeNull();
      expect(stored.mfaEnabled).toBe(true);
    });

    it('VE25 answers the sixth MFA request from one IP within a minute with 429', async () => {
      const { session } = await signedInUser();
      const sameIp = client();
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 6; attempt += 1) {
        statuses.push((await sameIp.post('/account/mfa/setup', {}, accessCookie(session))).status);
      }
      expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
    });

    it('VE04 rejects step-up with the correct password while the account is locked', async () => {
      const { id, session } = await signedInUser();
      await prisma.user.update({ where: { id }, data: { lockedUntil: new Date(Date.now() + 60_000) } });
      const response = await client().post('/account/mfa/setup', { currentPassword: STRONG_PASSWORD }, accessCookie(session));
      expect(response.status).toBe(401);
      expect(errorOf(response).code).toBe('INVALID_CREDENTIALS');
      expect((await sessionOf(id)).revokedAt).toBeNull();
    });

    it('VE30 evaluates at most five step-up passwords when twenty arrive in parallel', async () => {
      const { id, session } = await signedInUser();
      const responses = await Promise.all(
        Array.from({ length: 20 }, (_, attempt) =>
          client().post('/account/mfa/setup', { currentPassword: `wrong passphrase ${attempt}` }, accessCookie(session)),
        ),
      );
      expect(responses.every((response) => response.status === 401)).toBe(true);
      expect(await eventsOf(app, { userId: id, type: 'LOGIN_FAILED' })).toHaveLength(5);
      expect(await eventsOf(app, { userId: id, type: 'ACCOUNT_LOCKED' })).toHaveLength(1);
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).mfaPendingSecretEnc).toBeNull();
    });
  });

  describe('login with MFA', () => {
    it('V20 answers a correct password with a challenge cookie and creates no session', async () => {
      const { id, email } = await mfaUser();
      const sessionsBefore = await prisma.session.count({ where: { userId: id } });
      const response = await client().post('/auth/login', { email, password: STRONG_PASSWORD });
      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({ mfaRequired: true });
      const cookies = cookiesOf(response);
      expect([...cookies.keys()]).toEqual([CHALLENGE_COOKIE]);
      expect(cookies.get(CHALLENGE_COOKIE)?.attributes).toMatch(/Max-Age=300; Path=\/; .*HttpOnly; Secure; SameSite=Strict/);
      expect(await prisma.session.count({ where: { userId: id } })).toBe(sessionsBefore);
    });

    it('V20 creates an MFA session for a valid TOTP code and clears the challenge', async () => {
      const { id, email, secret } = await mfaUser();
      const response = await verify(await startLogin(email), await nextStepCode(secret));
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ user: { id, email, mfaEnabled: true, mfaSession: true } });
      expect(cookiesOf(response).get(CHALLENGE_COOKIE)?.value).toBe('');
      const me = await client().get('/auth/me', accessCookie(sessionCookiesOf(response)));
      expect(me.body).toMatchObject({ mfaSession: true });
      expect(await eventsOf(app, { userId: id, type: 'LOGIN_SUCCESS' })).toHaveLength(2);
    });

    it('V20 rejects a repeated TOTP code and the code already used by enable', async () => {
      const { email, secret, enableCode } = await mfaUser();
      expect((await verify(await startLogin(email), enableCode)).status).toBe(401);
      const next = await nextStepCode(secret);
      expect((await verify(await startLogin(email), next)).status).toBe(200);
      const repeated = await verify(await startLogin(email), next);
      expect(repeated.status).toBe(401);
      expect(errorOf(repeated).code).toBe('INVALID_CREDENTIALS');
    });

    it('V20 rejects verify without a challenge and does not accept tokens of the other kind', async () => {
      const { email, secret, recoveryCodes } = await mfaUser();
      expect((await client().post('/auth/mfa/verify', { code: await nextStepCode(secret) })).status).toBe(401);
      const challenge = await startLogin(email);
      expect((await client().get('/auth/me', { '__Host-gx_access': challenge })).status).toBe(401);
      const session = await mfaLogin(email, recoveryCodes[0] ?? '');
      expect((await verify(session.access, recoveryCodes[1] ?? '')).status).toBe(401);
    });

    it('V20 rejects a pending challenge after the account is blocked or its MFA is reset', async () => {
      const blocked = await mfaUser();
      const reset = await mfaUser();
      const ids = [blocked.id, reset.id];
      const sessionsBefore = await prisma.session.count({ where: { userId: { in: ids } } });
      const blockedChallenge = await startLogin(blocked.email);
      await prisma.user.update({ where: { id: blocked.id }, data: { status: 'BLOCKED' } });
      expect((await verify(blockedChallenge, blocked.recoveryCodes[0] ?? '')).status).toBe(401);
      const resetChallenge = await startLogin(reset.email);
      await prisma.user.update({ where: { id: reset.id }, data: { mfaEnabled: false, mfaSecretEnc: null } });
      expect((await verify(resetChallenge, reset.recoveryCodes[0] ?? '')).status).toBe(401);
      expect(await prisma.session.count({ where: { userId: { in: ids } } })).toBe(sessionsBefore);
    });

    it('VE04 rejects a correct code while the account is locked', async () => {
      const { id, email, recoveryCodes } = await mfaUser();
      const challenge = await startLogin(email);
      await prisma.user.update({ where: { id }, data: { lockedUntil: new Date(Date.now() + 60_000) } });
      const response = await verify(challenge, recoveryCodes[0] ?? '');
      expect(response.status).toBe(401);
      expect(errorOf(response).code).toBe('INVALID_CREDENTIALS');
      expect(await prisma.mfaRecoveryCode.count({ where: { userId: id, usedAt: null } })).toBe(10);
    });

    it('VE28 signs in with a recovery code once, records it and mails the remaining count', async () => {
      const { id, email, recoveryCodes } = await mfaUser();
      const code = recoveryCodes[2] ?? '';
      expect((await verify(await startLogin(email), code)).status).toBe(200);
      expect((await verify(await startLogin(email), code)).status).toBe(401);
      expect(await eventsOf(app, { userId: id, type: 'MFA_RECOVERY_CODE_USED' })).toHaveLength(1);
      const recoveryMails = (await mails.sent()).filter((mail) => mail.subject === 'A recovery code was used to sign in');
      expect(recoveryMails.map((mail) => mail.to)).toEqual([email]);
      expect(recoveryMails[0]?.text).toContain('9 unused codes');
    });

    it('VE03 lets exactly one of two parallel verifications with the same code succeed', async () => {
      const { email, secret, recoveryCodes } = await mfaUser();
      const totp = await nextStepCode(secret);
      const totpStatuses = await Promise.all([verify(await startLogin(email), totp), verify(await startLogin(email), totp)]);
      expect(totpStatuses.map((response) => response.status).sort()).toEqual([200, 401]);
      const recovery = recoveryCodes[0] ?? '';
      const recoveryStatuses = await Promise.all([
        verify(await startLogin(email), recovery),
        verify(await startLogin(email), recovery),
      ]);
      expect(recoveryStatuses.map((response) => response.status).sort()).toEqual([200, 401]);
    });

    it('VE26 keeps counting wrong codes across password logins and locks the account', async () => {
      const { id, email } = await mfaUser();
      const first = await startLogin(email);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect((await verify(first, '000000')).status).toBe(401);
      }
      const second = await startLogin(email);
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).failedLoginCount).toBe(4);
      expect((await verify(second, '000000')).status).toBe(401);
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).lockedUntil).not.toBeNull();
      expect(await eventsOf(app, { userId: id, type: 'MFA_FAILED' })).toHaveLength(5);
    });

    it('VE26 resets the counter only after a successful verification', async () => {
      const { id, email, recoveryCodes } = await mfaUser();
      const challenge = await startLogin(email);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await verify(challenge, '000000');
      }
      expect((await verify(challenge, recoveryCodes[0] ?? '')).status).toBe(200);
      const stored = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(stored.failedLoginCount).toBe(0);
      expect(stored.failedLoginWindowStart).toBeNull();
    });

    it('VE30 evaluates at most five codes when twenty wrong codes arrive in parallel', async () => {
      const { id, email } = await mfaUser();
      const challenge = await startLogin(email);
      const responses = await Promise.all(Array.from({ length: 20 }, () => verify(challenge, '000000')));
      expect(responses.every((response) => response.status === 401)).toBe(true);
      expect(await eventsOf(app, { userId: id, type: 'MFA_FAILED' })).toHaveLength(5);
      expect(await eventsOf(app, { userId: id, type: 'ACCOUNT_LOCKED' })).toHaveLength(1);
      expect(await eventsOf(app, { userId: id, type: 'LOGIN_LOCKED' })).toHaveLength(15);
    });

    it('VE30 keeps the owner signed in when a password holder locks the account through mfa/verify', async () => {
      const { id, email, session } = await mfaUser();
      const challenge = await startLogin(email);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await verify(challenge, '000000')).status).toBe(401);
      }
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).lockedUntil).not.toBeNull();
      expect((await client().get('/auth/me', accessCookie(session))).status).toBe(200);
    });

    it('VE30 keeps the lock of an MFA account after a password reset', async () => {
      const { id, email } = await mfaUser();
      const challenge = await startLogin(email);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await verify(challenge, '000000');
      }
      expect((await client().post('/auth/forgot-password', { email })).status).toBe(202);
      const newPassword = 'a brand new racing passphrase';
      expect((await client().post('/auth/reset-password', { token: await mails.tokenFor(email), newPassword })).status).toBe(204);
      const stored = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(stored.lockedUntil).not.toBeNull();
      expect(stored.failedLoginCount).toBe(5);
      const loginAttempt = await client().post('/auth/login', { email, password: newPassword });
      expect(loginAttempt.status).toBe(401);
      expect(errorOf(loginAttempt).code).toBe('INVALID_CREDENTIALS');
    });

    it('VE30 rejects an empty or malformed code with 400 without counting it', async () => {
      const { id, email } = await mfaUser();
      const challenge = await startLogin(email);
      for (const code of ['', '12345', 'not a code!']) {
        const response = await verify(challenge, code);
        expect(response.status).toBe(400);
        expect(errorOf(response).code).toBe('VALIDATION_FAILED');
      }
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).failedLoginCount).toBe(0);
    });
  });
});
