import { type BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { SecurityEventsService } from '../security-events/security-events.service.js';

@Injectable()
export class AfterCommit implements BeforeApplicationShutdown {
  private readonly logger = new Logger(AfterCommit.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(private readonly events: SecurityEventsService) {}

  run(task: string, work: () => void | Promise<unknown>): void {
    const execution = Promise.resolve()
      .then(async () => void (await work()))
      .catch((error: unknown) => this.report(task, error));
    this.pending.add(execution);
    void execution.finally(() => this.pending.delete(execution));
  }

  async drain(): Promise<void> {
    await Promise.all([...this.pending]);
  }

  beforeApplicationShutdown(): Promise<void> {
    return this.drain();
  }

  private async report(task: string, error: unknown): Promise<void> {
    this.logger.warn({ task, err: error }, 'After-commit task failed');
    try {
      await this.events.record({ type: 'AFTER_COMMIT_FAILED', severity: 'WARN', details: { task } });
    } catch (writeError) {
      this.logger.error({ task, err: writeError }, 'Security event write failed');
    }
  }
}
