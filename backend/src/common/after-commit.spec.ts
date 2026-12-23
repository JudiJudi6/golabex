import { Logger } from '@nestjs/common';
import { AfterCommit } from './after-commit.js';
import type { SecurityEventInput, SecurityEventsService } from '../security-events/security-events.service.js';

function setup() {
  const recorded: SecurityEventInput[] = [];
  const events = {
    record: jest.fn((input: SecurityEventInput) => {
      recorded.push(input);
      return Promise.resolve();
    }),
  };
  return { afterCommit: new AfterCommit(events as unknown as SecurityEventsService), recorded };
}

describe('AfterCommit', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it('VE14 records AFTER_COMMIT_FAILED instead of rejecting when a task fails', async () => {
    const { afterCommit, recorded } = setup();
    afterCommit.run('send-mail', () => Promise.reject(new Error('smtp down')));
    await afterCommit.drain();
    expect(recorded).toEqual([{ type: 'AFTER_COMMIT_FAILED', severity: 'WARN', details: { task: 'send-mail' } }]);
  });

  it('VE14 catches a task that throws synchronously', async () => {
    const { afterCommit, recorded } = setup();
    afterCommit.run('broken', () => {
      throw new Error('sync failure');
    });
    await afterCommit.drain();
    expect(recorded).toHaveLength(1);
  });

  it('A3 starts the task only after the caller has returned', async () => {
    const { afterCommit } = setup();
    const order: string[] = [];
    afterCommit.run('task', () => {
      order.push('task');
      return Promise.resolve();
    });
    order.push('caller');
    await afterCommit.drain();
    expect(order).toEqual(['caller', 'task']);
  });
});
