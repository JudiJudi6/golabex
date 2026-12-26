import { setTimeout as delay } from 'node:timers/promises';
import { RESPONSE_FLOOR_MS, withFailureFloor, withResponseFloor } from './response-floor.js';

const TIMER_TOLERANCE_MS = 5;

async function elapsed(work: () => Promise<unknown>): Promise<number> {
  const startedAt = performance.now();
  await work().catch(() => undefined);
  return performance.now() - startedAt;
}

describe('response floor', () => {
  it('V14 holds fast answers until the floor, whether the work succeeds or fails', async () => {
    const times = await Promise.all([
      elapsed(() => withResponseFloor(() => Promise.resolve('sent'))),
      elapsed(() => withResponseFloor(() => Promise.reject(new Error('refused')))),
      elapsed(() => withFailureFloor(() => Promise.reject(new Error('refused')))),
    ]);
    times.forEach((time) => expect(time).toBeGreaterThanOrEqual(RESPONSE_FLOOR_MS - TIMER_TOLERANCE_MS));
  });

  it('V14 keeps the result and the error of the work', async () => {
    const failure = new Error('refused');
    await expect(withResponseFloor(() => Promise.resolve('sent'))).resolves.toBe('sent');
    await expect(withResponseFloor(() => Promise.reject(failure))).rejects.toBe(failure);
    await expect(withFailureFloor(() => Promise.reject(failure))).rejects.toBe(failure);
  });

  it('V14 does not delay a success when only failures are held', async () => {
    expect(await elapsed(() => withFailureFloor(() => Promise.resolve('session')))).toBeLessThan(RESPONSE_FLOOR_MS / 2);
  });

  it('V14 adds nothing to work that already took longer than the floor', async () => {
    const time = await elapsed(() => withResponseFloor(() => delay(RESPONSE_FLOOR_MS + 50)));
    expect(time).toBeLessThan(2 * RESPONSE_FLOOR_MS);
  });
});
