import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { AdminAccountError, AdminAccountsService } from '../src/auth/admin-accounts.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { accessCookie, Client, createUser, eventsOf, login, MailCatcher, STRONG_PASSWORD, uniqueEmail } from './auth-helpers.js';
import { createApp, testConfig } from './create-app.js';

describe('create-admin CLI services', () => {
  let app: INestApplication;
  let mails: MailCatcher;
  let prisma: PrismaService;
  let accounts: AdminAccountsService;

  beforeEach(async () => {
    app = await createApp();
    mails = new MailCatcher(app);
    prisma = app.get(PrismaService);
    accounts = app.get(AdminAccountsService);
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  it('VE27 creates an active, verified admin without MFA and records ADMIN_CREATED', async () => {
    const email = uniqueEmail();
    await accounts.createAdmin(email, STRONG_PASSWORD);
    const admin = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(admin).toMatchObject({ role: 'ADMIN', status: 'ACTIVE', mfaEnabled: false });
    expect(admin.emailVerifiedAt).not.toBeNull();
    expect(admin.passwordHash).toMatch(/^\$argon2id\$/);
    const events = await eventsOf(app, { userId: admin.id, type: 'ADMIN_CREATED' });
    expect(events.map((event) => [event.severity, event.details])).toEqual([['HIGH', { actor: 'cli' }]]);
    expect((await login(app, email)).access).not.toBe('');
  });

  it('VE27 resolves the CLI services without an HTTP server', async () => {
    const context = await NestFactory.createApplicationContext(AppModule.register(testConfig()), { logger: false });
    expect(context.get(AdminAccountsService)).toBeInstanceOf(AdminAccountsService);
    await context.close();
  });

  it('VE27 refuses an existing email without changing the role of that account', async () => {
    const user = await createUser(app);
    await expect(accounts.createAdmin(user.email, STRONG_PASSWORD)).rejects.toThrow(
      new AdminAccountError('An account with this email already exists'),
    );
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe('BUYER');
    expect(await eventsOf(app, { type: 'ADMIN_CREATED', userId: user.id })).toHaveLength(0);
  });

  it('VE27 refuses a password outside the policy and an invalid email', async () => {
    const email = uniqueEmail();
    await expect(accounts.createAdmin(email, 'short')).rejects.toBeInstanceOf(AdminAccountError);
    await expect(accounts.createAdmin('not-an-email', STRONG_PASSWORD)).rejects.toThrow('Invalid email address');
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it('VE27 resets MFA, deletes recovery codes, signs out every session and records the CLI actor', async () => {
    const user = await createUser(app);
    const session = await login(app, user.email);
    await prisma.user.update({
      where: { id: user.id },
      data: { mfaEnabled: true, mfaSecretEnc: Buffer.alloc(45, 1), mfaLastStep: 1n },
    });
    await prisma.mfaRecoveryCode.create({ data: { userId: user.id, codeHash: Buffer.alloc(32, 2) } });
    await accounts.resetMfa(user.email);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored).toMatchObject({ mfaEnabled: false, mfaSecretEnc: null, mfaPendingSecretEnc: null, mfaLastStep: null });
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: user.id } })).toBe(0);
    expect((await new Client(app).get('/auth/me', accessCookie(session))).status).toBe(401);
    const events = await eventsOf(app, { userId: user.id, type: 'MFA_DISABLED' });
    expect(events.map((event) => [event.severity, event.details])).toEqual([['WARN', { actor: 'cli' }]]);
    expect((await mails.sent()).filter((mail) => mail.to === user.email).map((mail) => mail.subject)).toEqual([
      'Two-factor authentication is off',
    ]);
  });

  it('VE27 refuses to reset MFA that is not enabled and changes nothing', async () => {
    const user = await createUser(app);
    const session = await login(app, user.email);
    await expect(accounts.resetMfa(user.email)).rejects.toThrow('Two-factor authentication is not enabled for this account');
    expect((await new Client(app).get('/auth/me', accessCookie(session))).status).toBe(200);
    expect(await eventsOf(app, { userId: user.id, type: 'MFA_DISABLED' })).toHaveLength(0);
    expect((await mails.sent()).filter((mail) => mail.to === user.email)).toHaveLength(0);
  });

  it('VE27 refuses to reset MFA of an unknown email', async () => {
    await expect(accounts.resetMfa(uniqueEmail())).rejects.toThrow('No account with this email');
  });
});
