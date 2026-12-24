import { Injectable } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import type { RequestContext } from '../common/http/request-context.js';
import { type EmailTokenPurpose, Prisma, type UserRole } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import {
  EMAIL_VERIFICATION_TTL_MS,
  FAILED_LOGIN_WINDOW_MINUTES,
  LOCKOUT_DURATION_MINUTES,
  MAX_FAILED_LOGINS,
  PASSWORD_RESET_TTL_MS,
} from './auth.constants.js';
import type { LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto.js';
import { passwordPolicyViolations } from './password-policy.js';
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

type LoginCandidate = { id: string; email: string; passwordHash: string; status: string; lockedUntil: Date | null };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
  ) {}

  async register(dto: RegisterDto, context: RequestContext): Promise<void> {
    this.assertPasswordPolicy('password', dto.password, dto.email);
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
      const used = await tx.emailToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count === 0) {
        return false;
      }
      const activated = await tx.user.updateMany({
        where: { id: record.userId, status: 'PENDING_VERIFICATION' },
        data: { status: 'ACTIVE', emailVerifiedAt: new Date() },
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

  async login(dto: LoginDto, context: RequestContext): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, passwordHash: true, status: true, lockedUntil: true },
    });
    if (user === null) {
      await this.passwords.verifyAgainstDummy(dto.password);
      await this.events.recordAggregated('LOGIN_FAILED', 'INFO', context);
      throw new ApiError('INVALID_CREDENTIALS');
    }
    const valid = await this.passwords.verify(user.passwordHash, dto.password);
    if (user.lockedUntil !== null && user.lockedUntil > new Date()) {
      await this.events.record({ type: 'LOGIN_LOCKED', severity: 'WARN', userId: user.id, context });
      throw new ApiError('INVALID_CREDENTIALS');
    }
    if (!valid) {
      await this.registerFailedLogin(user, context);
      throw new ApiError('INVALID_CREDENTIALS');
    }
    if (user.status === 'BLOCKED') {
      await this.events.record({
        type: 'LOGIN_FAILED',
        severity: 'INFO',
        userId: user.id,
        context,
        details: { reason: 'blocked' },
      });
      throw new ApiError('INVALID_CREDENTIALS');
    }
    if (user.status === 'PENDING_VERIFICATION') {
      throw new ApiError('EMAIL_NOT_VERIFIED');
    }
    const rehashed = this.passwords.needsRehash(user.passwordHash) ? await this.passwords.hash(dto.password) : null;
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          failedLoginWindowStart: null,
          ...(rehashed === null ? {} : { passwordHash: rehashed }),
        },
      });
      return this.sessions.create(user.id, context, tx);
    });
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
      this.mail.send({ to: user.email, template: 'password-reset', data: { token } }),
    );
  }

  async resetPassword(dto: ResetPasswordDto, context: RequestContext): Promise<void> {
    const record = await this.findUsableEmailToken(dto.token, 'RESET_PASSWORD');
    this.assertPasswordPolicy('newPassword', dto.newPassword, record.user.email);
    const passwordHash = await this.passwords.hash(dto.newPassword);
    const reset = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const used = await tx.emailToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: now } });
      if (used.count === 0) {
        return false;
      }
      const updated = await tx.user.updateMany({
        where: { id: record.userId, status: { not: 'BLOCKED' } },
        data: { passwordHash, failedLoginCount: 0, failedLoginWindowStart: null, lockedUntil: null },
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
      this.mail.send({ to: record.user.email, template: 'password-changed', data: {} }),
    );
  }

  async me(user: AuthUser): Promise<MeResponse> {
    const found = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, email: true, displayName: true, role: true, mfaEnabled: true },
    });
    return { ...found, mfaSession: user.mfa };
  }

  private assertPasswordPolicy(field: string, password: string, email: string): void {
    const violations = passwordPolicyViolations(password, email);
    if (violations.length > 0) {
      throw new ApiError(
        'VALIDATION_FAILED',
        violations.map((code) => ({ field, code })),
      );
    }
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
        user: { select: { email: true, status: true } },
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

  private async issueEmailToken(
    tx: Prisma.TransactionClient,
    userId: string,
    purpose: EmailTokenPurpose,
    ttlMs: number,
  ): Promise<string> {
    const now = new Date();
    await tx.emailToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: now } });
    const token = generateToken();
    await tx.emailToken.create({
      data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + ttlMs) },
    });
    return token;
  }

  private async registerFailedLogin(user: LoginCandidate, context: RequestContext): Promise<void> {
    const rows = await this.prisma.$queryRaw<{ failed_login_count: number }[]>`
      UPDATE users SET
        failed_login_count = CASE
          WHEN failed_login_window_start IS NULL
            OR failed_login_window_start < now() - make_interval(mins => ${FAILED_LOGIN_WINDOW_MINUTES}::int)
          THEN 1 ELSE failed_login_count + 1 END,
        failed_login_window_start = CASE
          WHEN failed_login_window_start IS NULL
            OR failed_login_window_start < now() - make_interval(mins => ${FAILED_LOGIN_WINDOW_MINUTES}::int)
          THEN now() ELSE failed_login_window_start END
      WHERE id = ${user.id}::uuid
      RETURNING failed_login_count`;
    await this.events.record({ type: 'LOGIN_FAILED', severity: 'INFO', userId: user.id, context });
    if ((rows[0]?.failed_login_count ?? 0) < MAX_FAILED_LOGINS) {
      return;
    }
    const now = new Date();
    const locked = await this.prisma.user.updateMany({
      where: { id: user.id, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      data: { lockedUntil: new Date(now.getTime() + LOCKOUT_DURATION_MINUTES * 60_000) },
    });
    if (locked.count === 0) {
      return;
    }
    await this.events.record({ type: 'ACCOUNT_LOCKED', severity: 'WARN', userId: user.id, context });
    this.afterCommit.run('account-locked-email', () =>
      this.mail.send({ to: user.email, template: 'account-locked', data: { minutes: LOCKOUT_DURATION_MINUTES } }),
    );
  }
}
