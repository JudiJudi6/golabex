import { type BeforeApplicationShutdown, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { RequestContext } from '../common/http/request-context.js';
import { SECURITY_EVENT_WINDOW_MS } from '../common/security.constants.js';
import type { Prisma, Severity } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const SECURITY_EVENT_TYPES = [
  'REGISTER',
  'EMAIL_VERIFIED',
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGIN_LOCKED',
  'ACCOUNT_LOCKED',
  'LOGOUT',
  'REFRESH_TOKEN_REUSE',
  'REFRESH_TOKEN_REUSE_UNCONFIRMED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET',
  'PASSWORD_CHANGED',
  'BREEDER_APPLICATION_SUBMITTED',
  'ADMIN_ACTION',
  'MFA_ENABLED',
  'MFA_DISABLED',
  'MFA_FAILED',
  'MFA_RECOVERY_CODE_USED',
  'ADMIN_CREATED',
  'SEED_EXECUTED',
  'BID_REJECTED',
  'SUSPICIOUS_BID',
  'WEBHOOK_SIGNATURE_INVALID',
  'PAYMENT_EXPIRED',
  'PAYMENT_NOT_PAID',
  'PAYMENT_MISMATCH',
  'PAID_AFTER_EXPIRY',
  'ORIGIN_REJECTED',
  'ACCESS_DENIED',
  'EMAIL_FAILED',
  'EMAIL_SUPPRESSED',
  'AFTER_COMMIT_FAILED',
] as const;

export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];

export type SecurityEventInput = {
  type: SecurityEventType;
  severity: Severity;
  context?: RequestContext;
  userId?: string;
  details?: Prisma.InputJsonObject;
};

export type SecurityEventWriter = Pick<Prisma.TransactionClient, 'securityEvent'>;

type AggregationWindow = {
  type: SecurityEventType;
  severity: Severity;
  context: RequestContext;
  startedAt: number;
  count: number;
};

@Injectable()
export class SecurityEventsService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(SecurityEventsService.name);
  private readonly windows = new Map<string, AggregationWindow>();
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(false), SECURITY_EVENT_WINDOW_MS);
    this.timer.unref();
  }

  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.flush(true);
  }

  async record(input: SecurityEventInput, writer: SecurityEventWriter = this.prisma): Promise<void> {
    await writer.securityEvent.create({
      data: {
        type: input.type,
        severity: input.severity,
        userId: input.userId ?? null,
        ip: input.context?.ip ?? null,
        userAgent: input.context?.userAgent ?? null,
        requestId: input.context?.requestId ?? null,
        details: input.details,
      },
    });
  }

  async recordAggregated(type: SecurityEventType, severity: Severity, context: RequestContext): Promise<void> {
    const key = `${type}|${context.ip ?? ''}`;
    const now = Date.now();
    const current = this.windows.get(key);
    if (current !== undefined && now - current.startedAt < SECURITY_EVENT_WINDOW_MS) {
      current.count += 1;
      return;
    }
    this.windows.set(key, { type, severity, context, startedAt: now, count: 1 });
    if (current !== undefined) {
      await this.writeSummary(current);
    }
    await this.safely(this.record({ type, severity, context, details: { count: 1 } }));
  }

  async flush(all: boolean): Promise<void> {
    const now = Date.now();
    const closed: AggregationWindow[] = [];
    for (const [key, window] of this.windows) {
      if (all || now - window.startedAt >= SECURITY_EVENT_WINDOW_MS) {
        this.windows.delete(key);
        closed.push(window);
      }
    }
    await Promise.all(closed.map((window) => this.writeSummary(window)));
  }

  private async writeSummary(window: AggregationWindow): Promise<void> {
    if (window.count < 2) {
      return;
    }
    await this.safely(
      this.record({
        type: window.type,
        severity: window.severity,
        context: window.context,
        details: { count: window.count, windowStart: new Date(window.startedAt).toISOString(), aggregated: true },
      }),
    );
  }

  private async safely(write: Promise<void>): Promise<void> {
    try {
      await write;
    } catch (error) {
      this.logger.error({ err: error }, 'Security event write failed');
    }
  }
}
