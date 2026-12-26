import { Injectable } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { AuctionModerationService } from '../auctions/auction-moderation.service.js';
import { blockSellerAuctions } from '../auctions/block-auctions.js';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import type { RequestContext } from '../common/http/request-context.js';
import { Prisma, type UserRole, type UserStatus } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PaymentExpiryService } from '../payments/payment-expiry.service.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { ADMIN_DISPLAY_NAME, EMAIL_MAX_LENGTH } from './auth.constants.js';
import type { UsersQueryDto } from './auth.dto.js';
import { passwordPolicyViolations } from './password-policy.js';
import { PasswordsService } from './passwords.service.js';
import { SessionsService } from './sessions.service.js';

export class AdminAccountError extends Error {}

const CLI_ACTOR = { actor: 'cli' } as const;

export type AdminUserView = {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  mfaEnabled: boolean;
  createdAt: Date;
};

const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  status: true,
  mfaEnabled: true,
  createdAt: true,
} as const;

const MANAGEABLE = { role: { not: 'ADMIN' } } as const;

@Injectable()
export class AdminAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
    private readonly moderation: AuctionModerationService,
    private readonly payments: PaymentExpiryService,
  ) {}

  async createAdmin(email: string, password: string): Promise<void> {
    if (!isEmail(email) || email.length > EMAIL_MAX_LENGTH) {
      throw new AdminAccountError('Invalid email address');
    }
    const violations = passwordPolicyViolations(password, email);
    if (violations.length > 0) {
      throw new AdminAccountError(`Password rejected by the policy: ${violations.join(', ')}`);
    }
    const passwordHash = await this.passwords.hash(password);
    try {
      await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            displayName: ADMIN_DISPLAY_NAME,
            passwordHash,
            role: 'ADMIN',
            status: 'ACTIVE',
            emailVerifiedAt: new Date(),
          },
          select: { id: true },
        });
        await this.events.record({ type: 'ADMIN_CREATED', severity: 'HIGH', userId: user.id, details: CLI_ACTOR }, tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AdminAccountError('An account with this email already exists');
      }
      throw error;
    }
  }

  async resetMfa(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, mfaEnabled: true },
    });
    if (user === null) {
      throw new AdminAccountError('No account with this email');
    }
    if (!user.mfaEnabled) {
      throw new AdminAccountError('Two-factor authentication is not enabled for this account');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { mfaEnabled: false, mfaSecretEnc: null, mfaPendingSecretEnc: null, mfaLastStep: null },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await this.sessions.revokeAll(user.id, 'mfa_reset', tx);
      await this.events.record({ type: 'MFA_DISABLED', severity: 'WARN', userId: user.id, details: CLI_ACTOR }, tx);
    });
    this.afterCommit.run('mfa-disabled-email', () => this.mail.send({ to: user.email, template: 'mfa-disabled', data: {} }));
  }

  async list(query: UsersQueryDto): Promise<Page<AdminUserView>> {
    const where: Prisma.UserWhereInput = {
      ...(query.role === undefined ? {} : { role: query.role }),
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.q === undefined
        ? {}
        : {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' } },
              { displayName: { contains: query.q, mode: 'insensitive' } },
            ],
          }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: ADMIN_USER_SELECT,
        ...pageWindow(query.page),
      }),
      this.prisma.user.count({ where }),
    ]);
    return toPage(rows, query.page, total);
  }

  async block(admin: AuthUser, id: string, reason: string, context: RequestContext): Promise<AdminUserView> {
    const blocked = await lockingTransaction(this.prisma, async (tx) => {
      const moved = await tx.user.updateMany({
        where: { id, ...MANAGEABLE, status: { not: 'BLOCKED' } },
        data: { status: 'BLOCKED' },
      });
      if (moved.count === 0) {
        return null;
      }
      await this.sessions.revokeAll(id, 'admin_block', tx);
      const blockedAuctions = await blockSellerAuctions(tx, id, admin.id);
      await this.events.record(
        {
          type: 'ADMIN_ACTION',
          severity: 'WARN',
          userId: admin.id,
          context,
          details: { action: 'block_user', targetUserId: id, reason, blockedAuctions: blockedAuctions.length },
        },
        tx,
      );
      return { user: await tx.user.findUniqueOrThrow({ where: { id }, select: ADMIN_USER_SELECT }), blockedAuctions };
    });
    if (blocked === null) {
      return this.unchangedTarget(id);
    }
    const { user, blockedAuctions } = blocked;
    this.afterCommit.run('account-blocked-email', () => this.mail.send({ to: user.email, template: 'account-blocked', data: {} }));
    this.moderation.announce(blockedAuctions, null);
    this.afterCommit.run('blocked-buyer-payments', () => this.payments.expireOfBuyer(id));
    return user;
  }

  async unblock(admin: AuthUser, id: string, context: RequestContext): Promise<AdminUserView> {
    const unblocked = await this.prisma.$transaction(async (tx) => {
      const verified = await tx.user.updateMany({
        where: { id, ...MANAGEABLE, status: 'BLOCKED', emailVerifiedAt: { not: null } },
        data: { status: 'ACTIVE' },
      });
      const unverified = await tx.user.updateMany({
        where: { id, ...MANAGEABLE, status: 'BLOCKED', emailVerifiedAt: null },
        data: { status: 'PENDING_VERIFICATION' },
      });
      if (verified.count + unverified.count === 0) {
        return null;
      }
      await this.events.record(
        { type: 'ADMIN_ACTION', severity: 'INFO', userId: admin.id, context, details: { action: 'unblock_user', targetUserId: id } },
        tx,
      );
      return tx.user.findUniqueOrThrow({ where: { id }, select: ADMIN_USER_SELECT });
    });
    return unblocked ?? this.unchangedTarget(id);
  }

  private async unchangedTarget(id: string): Promise<AdminUserView> {
    const target = await this.prisma.user.findUnique({ where: { id }, select: ADMIN_USER_SELECT });
    if (target === null) {
      throw new ApiError('NOT_FOUND');
    }
    if (target.role === 'ADMIN') {
      throw new ApiError('FORBIDDEN');
    }
    return target;
  }
}
