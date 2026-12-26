import { Injectable } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import type { RequestContext } from '../common/http/request-context.js';
import { type EmailTokenPurpose, Prisma, type UserRole } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { EMAIL_VERIFICATION_TTL_MS, PASSWORD_RESET_TTL_MS } from './auth.constants.js';
import type { LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto.js';
import { LockoutService } from './lockout.service.js';
import { MfaService } from './mfa.service.js';
import { assertPasswordPolicy } from './password-policy.js';
import { PasswordsService } from './passwords.service.js';
import { type IssuedSession, SessionsService } from './sessions.service.js';
import { generateToken, hashToken } from './tokens.js';

export type MeResponse = {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  mfaEnabled: boolean;
  mfaSession: boolean;
};

export type LoginResult = { mfaRequired: false; session: IssuedSession } | { mfaRequired: true; challenge: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly lockout: LockoutService,
    private readonly mfa: MfaService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
  ) {}

  async register(dto: RegisterDto, context: RequestContext): Promise<void> {
    assertPasswordPolicy('password', dto.password, dto.email);
    const passwordHash = await this.passwords.hash(dto.password);
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { email: true } });
    if (existing !== null) {
      this.afterCommit.run('registration-attempt-email', () =>
        this.mail.send({ to: existing.email, template: 'registration-attempt', data: {} }),
      );
      return;
    }
    const token = await this.createPendingUser(dto, passwordHash, context);
    if (token !== null) {
      this.afterCommit.run('verify-email', () =>
        this.mail.send({ to: dto.email, template: 'verify-email', data: { token } }),
      );
    }
  }

  async verifyEmail(token: string, context: RequestContext): Promise<void> {
    const record = await this.findUsableEmailToken(token, 'VERIFY_EMAIL');
    const consumed = await this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, record.userId);
      const used = await tx.emailToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count === 0) {
        return false;
      }
      const activated = await tx.user.updateMany({
        where: { id: record.userId, status: 'PENDING_VERIFICATION' },
        data: { status: 'ACTIVE', emailVerifiedAt: new Date() },
      });
      await tx.emailToken.updateMany({
        where: { userId: record.userId, purpose: 'VERIFY_EMAIL', usedAt: null },
        data: { usedAt: new Date() },
      });
      if (activated.count === 1) {
        await this.events.record({ type: 'EMAIL_VERIFIED', severity: 'INFO', userId: record.userId, context }, tx);
      }
      return true;
    });
    if (!consumed) {
      throw new ApiError('INVALID_TOKEN');
    }
  }

  async resendVerification(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, email: true, status: true } });
    if (user === null || user.status !== 'PENDING_VERIFICATION') {
      return;
    }
    const token = await this.prisma.$transaction((tx) =>
      this.issueEmailToken(tx, user.id, 'VERIFY_EMAIL', EMAIL_VERIFICATION_TTL_MS),
    );
    this.afterCommit.run('verify-email', () => this.mail.send({ to: user.email, template: 'verify-email', data: { token } }));
  }

  async login(dto: LoginDto, context: RequestContext): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, passwordHash: true, status: true, mfaEnabled: true },
    });
    if (user === null) {
      await this.passwords.verifyAgainstDummy(dto.password);
      await this.events.recordAggregated('LOGIN_FAILED', 'INFO', context);
      throw new ApiError('INVALID_CREDENTIALS');
    }
    const valid = await this.passwords.verify(user.passwordHash, dto.password);
    const attempt = await this.lockout.attempt(user, context, { type: 'LOGIN_FAILED' }, () => Promise.resolve(valid ? true : null));
    if (attempt.status === 'locked') {
      await this.events.record({ type: 'LOGIN_LOCKED', severity: 'WARN', userId: user.id, context });
      throw new ApiError('INVALID_CREDENTIALS');
    }
    if (attempt.status === 'failed') {
      throw new ApiError('INVALID_CREDENTIALS');
    }
    if (user.status !== 'ACTIVE') {
      await this.events.record({
        type: 'LOGIN_FAILED',
        severity: 'INFO',
        userId: user.id,
        context,
        details: { reason: user.status === 'BLOCKED' ? 'blocked' : 'pending' },
      });
      throw new ApiError('INVALID_CREDENTIALS');
    }
    const rehashed = this.passwords.needsRehash(user.passwordHash) ? await this.passwords.hash(dto.password) : null;
    if (user.mfaEnabled) {
      if (rehashed !== null) {
        await this.prisma.user.updateMany({
          where: { id: user.id, passwordHash: user.passwordHash },
          data: { passwordHash: rehashed },
        });
      }
      return { mfaRequired: true, challenge: await this.sessions.issueMfaChallenge(user.id) };
    }
    const session = await this.prisma.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<{ unchanged: boolean }[]>`
        SELECT password_hash = ${user.passwordHash} AND status = 'ACTIVE' AND NOT mfa_enabled AS unchanged
        FROM users WHERE id = ${user.id}::uuid
        FOR UPDATE`;
      if (account?.unchanged !== true) {
        throw new ApiError('INVALID_CREDENTIALS');
      }
      await this.lockout.reset(tx, user.id);
      if (rehashed !== null) {
        await tx.user.update({ where: { id: user.id }, data: { passwordHash: rehashed } });
      }
      return this.sessions.create(user.id, context, tx);
    });
    return { mfaRequired: false, session };
  }

  async verifyMfa(
    challenge: string,
    code: string,
    context: RequestContext,
  ): Promise<{ session: IssuedSession; user: MeResponse }> {
    const userId = await this.sessions.verifyMfaChallenge(challenge);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, status: true, mfaEnabled: true, mfaSecretEnc: true },
    });
    if (user === null || user.status !== 'ACTIVE' || !user.mfaEnabled) {
      throw new ApiError('UNAUTHENTICATED');
    }
    const attempt = await this.lockout.attempt(user, context, { type: 'MFA_FAILED', reason: 'verify' }, async (tx) => {
      const factor = await this.mfa.consumeSecondFactor(tx, user, code);
      if (factor === null) {
        return null;
      }
      await this.lockout.reset(tx, user.id);
      const session = await this.sessions.create(user.id, context, tx, true);
      if (factor === 'totp') {
        return { session, remainingCodes: null };
      }
      await this.events.record({ type: 'MFA_RECOVERY_CODE_USED', severity: 'WARN', userId: user.id, context }, tx);
      return { session, remainingCodes: await tx.mfaRecoveryCode.count({ where: { userId: user.id, usedAt: null } }) };
    });
    if (attempt.status === 'locked') {
      await this.events.record({ type: 'LOGIN_LOCKED', severity: 'WARN', userId: user.id, context });
      throw new ApiError('INVALID_CREDENTIALS');
    }
    if (attempt.status === 'failed') {
      throw new ApiError('INVALID_CREDENTIALS');
    }
    const verified = attempt.value;
    const { remainingCodes } = verified;
    if (remainingCodes !== null) {
      this.afterCommit.run('mfa-recovery-code-used-email', () =>
        this.mail.send({ to: user.email, template: 'mfa-recovery-code-used', data: { remaining: remainingCodes } }),
      );
    }
    return { session: verified.session, user: await this.profile(user.id, true) };
  }

  async logout(user: AuthUser, context: RequestContext): Promise<void> {
    await this.sessions.revoke(user.sessionId, 'logout');
    await this.events.record({ type: 'LOGOUT', severity: 'INFO', userId: user.id, context });
  }

  async forgotPassword(email: string, context: RequestContext): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, email: true, status: true } });
    if (user === null || user.status === 'BLOCKED') {
      return;
    }
    const token = await this.prisma.$transaction(async (tx) => {
      const issued = await this.issueEmailToken(tx, user.id, 'RESET_PASSWORD', PASSWORD_RESET_TTL_MS);
      await this.events.record({ type: 'PASSWORD_RESET_REQUESTED', severity: 'INFO', userId: user.id, context }, tx);
      return issued;
    });
    this.afterCommit.run('password-reset-email', () =>
      this.mail.send({
        to: user.email,
        template: 'password-reset',
        data: { token },
        budgetPool: user.status === 'ACTIVE' ? 'recovery' : 'bulk',
      }),
    );
  }

  async resetPassword(dto: ResetPasswordDto, context: RequestContext): Promise<void> {
    const record = await this.findUsableEmailToken(dto.token, 'RESET_PASSWORD');
    assertPasswordPolicy('newPassword', dto.newPassword, record.user.email);
    const passwordHash = await this.passwords.hash(dto.newPassword);
    const reset = await this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, record.userId);
      const now = new Date();
      const used = await tx.emailToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: now } });
      if (used.count === 0) {
        return false;
      }
      const updated = await tx.user.updateMany({
        where: { id: record.userId, status: { not: 'BLOCKED' } },
        data: record.user.mfaEnabled
          ? { passwordHash }
          : { passwordHash, failedLoginCount: 0, failedLoginWindowStart: null, lockedUntil: null },
      });
      if (updated.count === 0) {
        return false;
      }
      await tx.emailToken.updateMany({
        where: { userId: record.userId, purpose: 'RESET_PASSWORD', usedAt: null },
        data: { usedAt: now },
      });
      await tx.user.updateMany({
        where: { id: record.userId, status: 'PENDING_VERIFICATION' },
        data: { status: 'ACTIVE', emailVerifiedAt: now },
      });
      await this.sessions.revokeAll(record.userId, 'password_reset', tx);
      await this.events.record({ type: 'PASSWORD_RESET', severity: 'INFO', userId: record.userId, context }, tx);
      return true;
    });
    if (!reset) {
      throw new ApiError('INVALID_TOKEN');
    }
    this.afterCommit.run('password-changed-email', () =>
      this.mail.send({ to: record.user.email, template: 'password-changed', data: { signedOut: 'all' } }),
    );
  }

  me(user: AuthUser): Promise<MeResponse> {
    return this.profile(user.id, user.mfa);
  }

  private async profile(userId: string, mfaSession: boolean): Promise<MeResponse> {
    const found = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, role: true, mfaEnabled: true },
    });
    return { ...found, mfaSession };
  }

  private async createPendingUser(dto: RegisterDto, passwordHash: string, context: RequestContext): Promise<string | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email: dto.email, displayName: dto.displayName, passwordHash },
          select: { id: true },
        });
        await this.events.record({ type: 'REGISTER', severity: 'INFO', userId: user.id, context }, tx);
        return this.issueEmailToken(tx, user.id, 'VERIFY_EMAIL', EMAIL_VERIFICATION_TTL_MS);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return null;
      }
      throw error;
    }
  }

  private async findUsableEmailToken(token: string, purpose: EmailTokenPurpose) {
    const record = await this.prisma.emailToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        userId: true,
        purpose: true,
        expiresAt: true,
        usedAt: true,
        user: { select: { email: true, status: true, mfaEnabled: true } },
      },
    });
    if (
      record === null ||
      record.purpose !== purpose ||
      record.usedAt !== null ||
      record.expiresAt <= new Date() ||
      record.user.status === 'BLOCKED'
    ) {
      throw new ApiError('INVALID_TOKEN');
    }
    return record;
  }

  private async lockAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  }

  private async issueEmailToken(
    tx: Prisma.TransactionClient,
    userId: string,
    purpose: EmailTokenPurpose,
    ttlMs: number,
  ): Promise<string> {
    const now = new Date();
    const token = generateToken();
    await tx.emailToken.create({
      data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + ttlMs) },
    });
    return token;
  }
}
