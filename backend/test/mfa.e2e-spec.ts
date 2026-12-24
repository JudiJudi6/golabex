import type { INestApplication } from '@nestjs/common';
import { generate } from 'otplib';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  accessCookie,
  Client,
  createUser,
  eventsOf,
  login,
  MailCatcher,
  type SessionCookies,
  STRONG_PASSWORD,
} from './auth-helpers.js';
import { createApp, errorOf } from './create-app.js';

const RECOVERY_CODE_FORMAT = /^[a-z2-7]{5}(-[a-z2-7]{5}){3}$/;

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

  async function enable(session: SessionCookies): Promise<{ secret: string; recoveryCodes: string[] }> {
    const secret = await setup(session);
    const response = await client().post(
      '/account/mfa/enable',
      { currentPassword: STRONG_PASSWORD, code: await generate({ secret }) },
      accessCookie(session),
    );
    expect(response.status).toBe(200);
    return { secret, recoveryCodes: (response.body as { recoveryCodes: string[] }).recoveryCodes };
  }

  const nextStepCode = (secret: string) => generate({ secret, epoch: Math.floor(Date.now() / 1000) + 30 });

  const disable = (session: SessionCookies, code: string, from = client()) =>
    from.post('/account/mfa/disable', { currentPassword: STRONG_PASSWORD, code }, accessCookie(session));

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

    it('A5 answers enable without setup with MFA_SETUP_REQUIRED', async () => {
      const { session } = await signedInUser();
      const response = await client().post(
        '/account/mfa/enable',
        { currentPassword: STRONG_PASSWORD, code: '123456' },
        accessCookie(session),
      );
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('MFA_SETUP_REQUIRED');
    });

    it('A2 enables MFA, records the used time step, signs out other sessions and mails the owner', async () => {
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

    it('A2 does not accept the code used by enable a second time', async () => {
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
    it('A5 answers disable with MFA off with MFA_NOT_ENABLED and an admin with FORBIDDEN', async () => {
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

    it('A4 disables MFA with a TOTP code, clears secrets and codes and keeps only the current session', async () => {
      const { id, email, session } = await signedInUser();
      const { secret } = await enable(session);
      const other = await login(app, email);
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
  });
});
