import { Injectable } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import type { RequestContext } from '../common/http/request-context.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import type { PasswordChangeDto, ProfileDto } from './auth.dto.js';
import { AuthService, type MeResponse } from './auth.service.js';
import { assertPasswordPolicy } from './password-policy.js';
import { PasswordsService } from './passwords.service.js';
import { SessionsService } from './sessions.service.js';
import { StepUpService } from './step-up.service.js';

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly stepUp: StepUpService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
  ) {}

  async updateProfile(user: AuthUser, dto: ProfileDto): Promise<MeResponse> {
    await this.prisma.user.update({ where: { id: user.id }, data: { displayName: dto.displayName } });
    return this.auth.me(user);
  }

  async changePassword(auth: AuthUser, dto: PasswordChangeDto, context: RequestContext): Promise<void> {
    const user = await this.stepUp.confirmPassword(auth, dto.currentPassword, context);
    assertPasswordPolicy('newPassword', dto.newPassword, user.email);
    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({ where: { id: user.id, status: 'ACTIVE' }, data: { passwordHash } });
      if (updated.count === 0) {
        throw new ApiError('UNAUTHENTICATED');
      }
      await this.sessions.revokeOthers(user.id, auth.sessionId, 'password_changed', tx);
      await this.events.record({ type: 'PASSWORD_CHANGED', severity: 'INFO', userId: user.id, context }, tx);
    });
    this.afterCommit.run('password-changed-email', () =>
      this.mail.send({ to: user.email, template: 'password-changed', data: { signedOut: 'others' } }),
    );
  }
}
