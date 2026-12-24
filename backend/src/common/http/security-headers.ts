import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

const API_DOCS_PATH = '/api/docs';

const apiHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  },
  strictTransportSecurity: false,
});

const docsHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      frameAncestors: ["'none'"],
    },
  },
  strictTransportSecurity: false,
});

export function securityHeaders(request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Cache-Control', 'no-store');
  if (request.path === API_DOCS_PATH || request.path.startsWith(`${API_DOCS_PATH}/`)) {
    docsHeaders(request, response, next);
    return;
  }
  apiHeaders(request, response, next);
}
