export const REALTIME_NAMESPACE = '/auctions';

export const MAX_MESSAGE_BYTES = 1_024;

export const MAX_CONNECTIONS_PER_IP = 20;

export const MAX_ROOMS_PER_CONNECTION = 10;

export const JOIN_THROTTLE = { limit: 30, ttlMs: 60_000 } as const;
