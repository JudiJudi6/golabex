import type { IncomingMessage } from 'node:http';

export function clientIpOf(request: IncomingMessage): string | null {
  const header = request.headers['x-forwarded-for'];
  const forwarded = (Array.isArray(header) ? header.join(',') : header)?.split(',').at(-1)?.trim();
  return forwarded || (request.socket.remoteAddress ?? null);
}
