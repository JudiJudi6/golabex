import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { finalize, type Observable } from 'rxjs';
import { ApiError } from '../common/errors/api-error.js';
import { UPLOAD_CONCURRENCY } from './auctions.constants.js';

@Injectable()
export class UploadSlotInterceptor implements NestInterceptor {
  private active = 0;

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.active >= UPLOAD_CONCURRENCY) {
      throw new ApiError('SERVICE_BUSY');
    }
    this.active += 1;
    return next.handle().pipe(finalize(() => (this.active -= 1)));
  }
}
