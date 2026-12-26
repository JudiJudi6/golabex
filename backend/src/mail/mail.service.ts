import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import {
  BUDGET_POOL_SHARES,
  type BudgetPool,
  MAIL_LIMITS_PER_WINDOW,
  MAIL_RATE_WINDOW_MS,
  MAIL_RETRY_DELAY_MS,
  MAIL_TIMEOUT_MS,
  MAILPIT_SEND_URL,
  MAILPIT_SENDER,
  RESEND_SEND_URL,
  TEMPLATE_BUDGET_POOLS,
  TEMPLATE_OUTSIDE_DAILY_BUDGET,
  TEMPLATE_RATE_WINDOWS_MS,
} from './mail.constants.js';
import { type MailContent, type MailTemplateName, type MailTemplates, renderMail } from './mail.templates.js';

export type MailMessage<K extends MailTemplateName> = {
  to: string;
  template: K;
  data: MailTemplates[K];
  budgetPool?: BudgetPool;
};

type TransportRequest = { url: string; headers: Record<string, string>; body: unknown };

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly recentSends = new Map<string, number[]>();
  private dailyCount = { day: '', count: 0, pools: { bulk: 0, recovery: 0 } };

  constructor(
    private readonly config: AppConfig,
    private readonly events: SecurityEventsService,
  ) {}

  async send<K extends MailTemplateName>(message: MailMessage<K>): Promise<boolean> {
    const { to, template, budgetPool = TEMPLATE_BUDGET_POOLS[template] } = message;
    const admittedAt = Date.now();
    if (!this.admit(to, template, budgetPool, admittedAt)) {
      await this.events.record({ type: 'EMAIL_SUPPRESSED', severity: 'WARN', details: { template } });
      return false;
    }
    const content = renderMail(template, message.data, this.config.appOrigin);
    try {
      await this.deliverWithRetry(to, content);
      return true;
    } catch (error) {
      this.release(to, template, admittedAt);
      this.logger.warn({ template, reason: describe(error) }, 'Email delivery failed');
      await this.events.record({ type: 'EMAIL_FAILED', severity: 'WARN', details: { template } });
      return false;
    }
  }

  private admit(to: string, template: MailTemplateName, pool: BudgetPool | undefined, now: number): boolean {
    const day = new Date(now).toISOString().slice(0, 10);
    if (this.dailyCount.day !== day) {
      this.dailyCount = { day, count: 0, pools: { bulk: 0, recovery: 0 } };
    }
    const budgeted = template !== TEMPLATE_OUTSIDE_DAILY_BUDGET;
    const { dailyBudget } = this.config.mail;
    if (budgeted && this.dailyCount.count >= dailyBudget) {
      return false;
    }
    if (pool !== undefined && this.dailyCount.pools[pool] >= Math.floor(dailyBudget * BUDGET_POOL_SHARES[pool])) {
      return false;
    }
    this.prune(now);
    const key = rateKey(to, template);
    const window = TEMPLATE_RATE_WINDOWS_MS[template] ?? MAIL_RATE_WINDOW_MS;
    const recent = (this.recentSends.get(key) ?? []).filter((time) => now - time < window);
    if (recent.length >= MAIL_LIMITS_PER_WINDOW[template]) {
      return false;
    }
    this.recentSends.set(key, [...recent, now]);
    if (budgeted) {
      this.dailyCount.count += 1;
    }
    if (pool !== undefined) {
      this.dailyCount.pools[pool] += 1;
    }
    return true;
  }

  private release(to: string, template: MailTemplateName, admittedAt: number): void {
    const key = rateKey(to, template);
    const sends = this.recentSends.get(key) ?? [];
    const index = sends.indexOf(admittedAt);
    this.recentSends.set(
      key,
      sends.filter((_time, position) => position !== index),
    );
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

function rateKey(to: string, template: MailTemplateName): string {
  return `${template}|${to.toLowerCase()}`;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
