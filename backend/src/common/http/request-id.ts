import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function assignRequestId(request: Request, _response: Response, next: NextFunction): void {
  request.id = randomUUID();
  next();
}
