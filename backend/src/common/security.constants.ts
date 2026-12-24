export const JSON_BODY_LIMIT = '100kb';
export const GLOBAL_THROTTLE = { ttlMs: 60_000, limit: 100 } as const;
export const STATE_CHANGING_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export const SERVICE_BUSY_RETRY_AFTER_SECONDS = 5;
export const SECURITY_EVENT_WINDOW_MS = 60_000;
export const USER_AGENT_MAX_LENGTH = 200;
