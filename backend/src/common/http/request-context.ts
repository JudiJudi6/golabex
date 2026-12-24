import type { Request } from 'express';
import { USER_AGENT_MAX_LENGTH } from '../security.constants.js';

export type RequestContext = { ip: string | null; userAgent: string | null; requestId: string | null };

export function requestContext(request: Request): RequestContext {
  const userAgent = request.headers['user-agent'];
  return {
    ip: request.ip ?? null,
    userAgent: userAgent === undefined ? null : userAgent.slice(0, USER_AGENT_MAX_LENGTH),
    requestId: typeof request.id === 'string' ? request.id : null,
  };
}
