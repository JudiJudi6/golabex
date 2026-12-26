export const REPORT_THROTTLE = { limit: 10, ttlMs: 86_400_000 } as const;
export const REPORT_DETAILS_LENGTH = { min: 10, max: 1000 } as const;
export const REPORT_ACTIONS = ['DISMISS', 'BLOCK_AUCTION'] as const;
