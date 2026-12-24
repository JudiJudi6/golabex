import { Injectable } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { AfterCommit } from '../common/after-commit.js';
import { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { ADMIN_DISPLAY_NAME, EMAIL_MAX_LENGTH } from './auth.constants.js';
import { passwordPolicyViolations } from './password-policy.js';
import { PasswordsService } from './passwords.service.js';
import { SessionsService } from './sessions.service.js';

export class AdminAccountError extends Error {}

const CLI_ACTOR = { actor: 'cli' } as const;

@Injectable()
export class AdminAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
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
}
