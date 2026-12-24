import { Injectable } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import type { RequestContext } from '../common/http/request-context.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { FAILED_LOGIN_WINDOW_MINUTES, LOCKOUT_DURATION_MINUTES, MAX_FAILED_LOGINS } from './auth.constants.js';

export type LockoutSubject = { id: string; email: string };

export type FailureEvent = 'LOGIN_FAILED' | 'MFA_FAILED';

@Injectable()
export class LockoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
  ) {}

  isLocked(lockedUntil: Date | null): boolean {
    return lockedUntil !== null && lockedUntil > new Date();
  }

  async registerFailure(
    user: LockoutSubject,
    context: RequestContext,
    type: FailureEvent = 'LOGIN_FAILED',
    reason?: string,
  ): Promise<boolean> {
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
    await this.events.record({
      type,
      severity: 'INFO',
      userId: user.id,
      context,
      ...(reason === undefined ? {} : { details: { reason } }),
    });
    if ((rows[0]?.failed_login_count ?? 0) < MAX_FAILED_LOGINS) {
      return false;
    }
    const now = new Date();
    const locked = await this.prisma.user.updateMany({
      where: { id: user.id, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      data: { lockedUntil: new Date(now.getTime() + LOCKOUT_DURATION_MINUTES * 60_000) },
    });
    if (locked.count === 0) {
      return false;
    }
    await this.events.record({ type: 'ACCOUNT_LOCKED', severity: 'WARN', userId: user.id, context });
    this.afterCommit.run('account-locked-email', () =>
      this.mail.send({ to: user.email, template: 'account-locked', data: { minutes: LOCKOUT_DURATION_MINUTES } }),
    );
    return true;
  }

  async reset(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.user.update({ where: { id: userId }, data: { failedLoginCount: 0, failedLoginWindowStart: null } });
  }
}
