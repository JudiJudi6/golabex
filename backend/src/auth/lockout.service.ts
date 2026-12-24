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

export type AttemptFailure = { type: FailureEvent; reason?: string };

export type AttemptOutcome<T> = { status: 'locked' } | { status: 'failed'; locked: boolean } | { status: 'passed'; value: T };

@Injectable()
export class LockoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
  ) {}

  async attempt<T>(
    subject: LockoutSubject,
    context: RequestContext,
    failure: AttemptFailure,
    check: (tx: Prisma.TransactionClient) => Promise<T | null>,
  ): Promise<AttemptOutcome<T>> {
    const outcome = await this.prisma.$transaction(async (tx): Promise<AttemptOutcome<T>> => {
      const rows = await tx.$queryRaw<{ locked_until: Date | null }[]>`
        SELECT locked_until FROM users WHERE id = ${subject.id}::uuid FOR UPDATE`;
      const lockedUntil = rows[0]?.locked_until ?? null;
      if (lockedUntil !== null && lockedUntil > new Date()) {
        return { status: 'locked' };
      }
      const value = await check(tx);
      if (value !== null) {
        return { status: 'passed', value };
      }
      return { status: 'failed', locked: await this.registerFailure(tx, subject, context, failure) };
    });
    if (outcome.status === 'failed' && outcome.locked) {
      this.afterCommit.run('account-locked-email', () =>
        this.mail.send({ to: subject.email, template: 'account-locked', data: { minutes: LOCKOUT_DURATION_MINUTES } }),
      );
    }
    return outcome;
  }

  private async registerFailure(
    tx: Prisma.TransactionClient,
    subject: LockoutSubject,
    context: RequestContext,
    failure: AttemptFailure,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ failed_login_count: number }[]>`
      UPDATE users SET
        failed_login_count = CASE
          WHEN failed_login_window_start IS NULL
            OR failed_login_window_start < now() - make_interval(mins => ${FAILED_LOGIN_WINDOW_MINUTES}::int)
          THEN 1 ELSE failed_login_count + 1 END,
        failed_login_window_start = CASE
          WHEN failed_login_window_start IS NULL
            OR failed_login_window_start < now() - make_interval(mins => ${FAILED_LOGIN_WINDOW_MINUTES}::int)
          THEN now() ELSE failed_login_window_start END
      WHERE id = ${subject.id}::uuid
      RETURNING failed_login_count`;
    await this.events.record(
      {
        type: failure.type,
        severity: 'INFO',
        userId: subject.id,
        context,
        ...(failure.reason === undefined ? {} : { details: { reason: failure.reason } }),
      },
      tx,
    );
    if ((rows[0]?.failed_login_count ?? 0) < MAX_FAILED_LOGINS) {
      return false;
    }
    await tx.user.update({
      where: { id: subject.id },
      data: { lockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MINUTES * 60_000) },
    });
    await this.events.record({ type: 'ACCOUNT_LOCKED', severity: 'WARN', userId: subject.id, context }, tx);
    return true;
  }

  async reset(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.user.update({ where: { id: userId }, data: { failedLoginCount: 0, failedLoginWindowStart: null } });
  }
}
