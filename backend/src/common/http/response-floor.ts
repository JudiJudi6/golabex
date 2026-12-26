import { setTimeout as delay } from 'node:timers/promises';

export const RESPONSE_FLOOR_MS = 300;

async function holdUntilFloor(startedAt: number): Promise<void> {
  const remaining = startedAt + RESPONSE_FLOOR_MS - performance.now();
  if (remaining > 0) {
    await delay(remaining);
  }
}

export async function withResponseFloor<T>(work: () => Promise<T>): Promise<T> {
  const startedAt = performance.now();
  try {
    return await work();
  } finally {
    await holdUntilFloor(startedAt);
  }
}

export async function withFailureFloor<T>(work: () => Promise<T>): Promise<T> {
  const startedAt = performance.now();
  try {
    return await work();
  } catch (error) {
    await holdUntilFloor(startedAt);
    throw error;
  }
}
