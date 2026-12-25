export const BID_THROTTLE = { limit: 10, ttlMs: 60_000 } as const;

export const BID_LOCK_TIMEOUT = '2s';

export const REPEATED_REJECTIONS = { count: 20, windowMs: 600_000 } as const;
