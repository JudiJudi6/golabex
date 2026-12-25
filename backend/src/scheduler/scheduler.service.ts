import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { AuctionClosingService } from '../payments/auction-closing.service.js';
import { CLOSE_AUCTIONS_INTERVAL_MS } from './scheduler.constants.js';

@Injectable()
export class SchedulerService implements OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly running = new Map<string, Promise<void>>();
  private stopped = false;

  constructor(private readonly closing: AuctionClosingService) {}

  start(): void {
    this.repeat('close-auctions', CLOSE_AUCTIONS_INTERVAL_MS, () => this.closing.closeExpired());
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    this.timers.forEach((timer) => clearTimeout(timer));
    await Promise.all(this.running.values());
  }

  private repeat(task: string, intervalMs: number, work: () => Promise<void>): void {
    const execution = work()
      .catch((error: unknown) => this.logger.error({ err: error, task }, 'Scheduled task failed'))
      .then(() => {
        if (!this.stopped) {
          this.timers.set(task, setTimeout(() => this.repeat(task, intervalMs, work), intervalMs));
        }
      });
    this.running.set(task, execution);
  }
}
