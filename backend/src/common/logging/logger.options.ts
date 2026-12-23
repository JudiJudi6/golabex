import type { Params } from 'nestjs-pino';

const HEALTH_PATH = '/api/v1/health';

export const REDACTED_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["stripe-signature"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.token',
  '*.code',
  '*.secret',
];

export const loggerOptions: Params = {
  pinoHttp: {
    genReqId: (request) => request.id,
    redact: { paths: REDACTED_PATHS, censor: '[REDACTED]' },
    autoLogging: { ignore: (request) => request.url === HEALTH_PATH },
    serializers: {
      req: (request: { id: string; method: string; url: string; remoteAddress?: string }) => ({
        id: request.id,
        method: request.method,
        path: request.url.split('?')[0],
        remoteAddress: request.remoteAddress,
      }),
      res: (response: { statusCode: number }) => ({ statusCode: response.statusCode }),
    },
  },
};
