import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SECURITY_ALERT_COOLDOWN_MS, SECURITY_ALERT_LOOKBACK_MS } from './security-alerts.constants.js';

type HighEvent = { id: string; type: string; createdAt: Date; requestId: string | null };

@Injectable()
export class SecurityAlertsService {
  private readonly alertedAt = new Map<string, number>();
  private reported = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
  ) {}

  async sendPending(): Promise<void> {
    const now = Date.now();
    const recent = await this.prisma.securityEvent.findMany({
      where: { severity: 'HIGH', createdAt: { gte: new Date(now - SECURITY_ALERT_LOOKBACK_MS) } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, type: true, createdAt: true, requestId: true },
    });
    this.reported = new Set(recent.map(({ id }) => id).filter((id) => this.reported.has(id)));
    const pending = recent.filter(({ id }) => !this.reported.has(id));
    for (const type of new Set(pending.map((event) => event.type))) {
      if (now - (this.alertedAt.get(type) ?? 0) >= SECURITY_ALERT_COOLDOWN_MS) {
        await this.alert(
          type,
          pending.filter((event) => event.type === type),
          now,
        );
      }
    }
  }

  private async alert(type: string, events: HighEvent[], now: number): Promise<void> {
    const [first, last] = [events[0], events.at(-1)];
    if (first === undefined || last === undefined) {
      return;
    }
    const delivered = await this.mail.send({
      to: this.config.mail.securityAlertEmail,
      template: 'security-alert',
      data: { type, count: events.length, firstAt: first.createdAt, lastAt: last.createdAt, requestId: last.requestId },
    });
    if (!delivered) {
      return;
    }
    this.alertedAt.set(type, now);
    events.forEach(({ id }) => this.reported.add(id));
  }
}
