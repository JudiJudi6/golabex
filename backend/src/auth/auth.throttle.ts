import { Throttle } from '@nestjs/throttler';
import { AUTH_THROTTLE_TTL_MS } from './auth.constants.js';

export const limitPerMinute = (perMinute: number) => Throttle({ default: { limit: perMinute, ttl: AUTH_THROTTLE_TTL_MS } });
