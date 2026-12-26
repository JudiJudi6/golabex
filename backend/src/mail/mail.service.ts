import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import {
  BULK_BUDGET_SHARE,
  BULK_TEMPLATES,
  MAIL_LIMITS_PER_HOUR,
  MAIL_RATE_WINDOW_MS,
  MAIL_RETRY_DELAY_MS,
  MAIL_TIMEOUT_MS,
  MAILPIT_SEND_URL,
  MAILPIT_SENDER,
  RESEND_SEND_URL,
  TEMPLATE_OUTSIDE_DAILY_BUDGET,
} from './mail.constants.js';
import { type MailContent, type MailTemplateName, type MailTemplates, renderMail } from './mail.templates.js';

export type MailMessage<K extends MailTemplateName> = { to: string; template: K; data: MailTemplates[K] };

type TransportRequest = { url: string; headers: Record<string, string>; body: unknown };

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly recentSends = new Map<string, number[]>();
  private dailyCount = { day: '', count: 0, bulk: 0 };

  constructor(
    private readonly config: AppConfig,
    private readonly events: SecurityEventsService,
  ) {}

  async send<K extends MailTemplateName>(message: MailMessage<K>): Promise<boolean> {
    if (!this.admit(message.to, message.template, Date.now())) {
      await this.events.record({ type: 'EMAIL_SUPPRESSED', severity: 'WARN', details: { template: message.template } });
      return false;
    }
    const content = renderMail(message.template, message.data, this.config.appOrigin);
    try {
      await this.deliverWithRetry(message.to, content);
      return true;
    } catch (error) {
      this.logger.warn({ template: message.template, reason: describe(error) }, 'Email delivery failed');
      await this.events.record({ type: 'EMAIL_FAILED', severity: 'WARN', details: { template: message.template } });
      return false;
    }
  }

  private admit(to: string, template: MailTemplateName, now: number): boolean {
    const day = new Date(now).toISOString().slice(0, 10);
    if (this.dailyCount.day !== day) {
      this.dailyCount = { day, count: 0, bulk: 0 };
    }
    const budgeted = template !== TEMPLATE_OUTSIDE_DAILY_BUDGET;
    const bulk = BULK_TEMPLATES.has(template);
    const { dailyBudget } = this.config.mail;
    if (budgeted && this.dailyCount.count >= dailyBudget) {
      return false;
    }
    if (bulk && this.dailyCount.bulk >= Math.floor(dailyBudget * BULK_BUDGET_SHARE)) {
      return false;
    }
    this.prune(now);
    const key = `${template}|${to.toLowerCase()}`;
    const recent = this.recentSends.get(key) ?? [];
    if (recent.length >= MAIL_LIMITS_PER_HOUR[template]) {
      return false;
    }
    this.recentSends.set(key, [...recent, now]);
    if (budgeted) {
      this.dailyCount.count += 1;
    }
    if (bulk) {
      this.dailyCount.bulk += 1;
    }
    return true;
  }

  private prune(now: number): void {
    for (const [key, times] of this.recentSends) {
      const recent = times.filter((time) => now - time < MAIL_RATE_WINDOW_MS);
      if (recent.length === 0) {
        this.recentSends.delete(key);
      } else {
        this.recentSends.set(key, recent);
      }
    }
  }

  private async deliverWithRetry(to: string, content: MailContent): Promise<void> {
    try {
      await this.deliver(to, content);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, MAIL_RETRY_DELAY_MS));
      await this.deliver(to, content);
    }
  }

  private async deliver(to: string, content: MailContent): Promise<void> {
    const request = this.transportRequest(to, content);
    const response = await fetch(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...request.headers },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Mail transport responded with status ${response.status}`);
    }
  }

  private transportRequest(to: string, content: MailContent): TransportRequest {
    const mail = this.config.mail;
    if (mail.transport === 'resend') {
      return {
        url: RESEND_SEND_URL,
        headers: { Authorization: `Bearer ${mail.resendApiKey}` },
        body: { from: mail.from, to: [to], subject: content.subject, text: content.text, html: content.html },
      };
    }
    return {
      url: MAILPIT_SEND_URL,
      headers: {},
      body: {
        From: { Email: MAILPIT_SENDER, Name: 'GolabEx' },
        To: [{ Email: to }],
        Subject: content.subject,
        Text: content.text,
        HTML: content.html,
      },
    };
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
