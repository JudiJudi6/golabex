export const BID_THROTTLE = { limit: 10, ttlMs: 60_000 } as const;

export const BID_LOCK_TIMEOUT = '2s';

export const REPEATED_REJECTIONS = { count: 20, windowMs: 600_000 } as const;

export const SHARED_IP_WINDOW_MS = 604_800_000;

export const NEW_ACCOUNT_RULE = { maxAgeMs: 86_400_000, minBidsOnSeller: 3 } as const;

export const SELLER_FOCUS_RULE = { minBids: 5, share: 0.5 } as const;
