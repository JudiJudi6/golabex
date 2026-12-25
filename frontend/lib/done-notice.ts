import { pickAllowed } from './list-query';

const DONE_KEYS = ['created', 'published', 'cancelled'] as const;
export type DoneKey = (typeof DONE_KEYS)[number];

export function doneKey(value: string | null): DoneKey | null {
  return pickAllowed(value, DONE_KEYS);
}

export function withDone(path: string, key: DoneKey): string {
  return `${path}?done=${key}`;
}
