import { ApiError } from './errors/api-error.js';
import { Semaphore } from './semaphore.js';

describe('Semaphore', () => {
  it('runs at most the allowed number of tasks at once and rejects with SERVICE_BUSY when the queue is full', async () => {
    const semaphore = new Semaphore(2, 1);
    let running = 0;
    let peak = 0;
    const releases: (() => void)[] = [];
    const task = () =>
      semaphore.run(async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise<void>((resolve) => releases.push(resolve));
        running -= 1;
      });
    const accepted = [task(), task(), task()];
    await expect(task()).rejects.toEqual(new ApiError('SERVICE_BUSY'));
    while (releases.length > 0 || running > 0) {
      releases.shift()?.();
      await new Promise((resolve) => setImmediate(resolve));
    }
    await Promise.all(accepted);
    expect(peak).toBe(2);
  });
});
