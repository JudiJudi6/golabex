export const DATABASE_POOL = { max: 10, connectionTimeoutMillis: 5_000 } as const;

export const TRANSACTION_OPTIONS = { maxWait: 2_000, timeout: 5_000 } as const;

export const LOCK_TIMEOUT = '2s';
