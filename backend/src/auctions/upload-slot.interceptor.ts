import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { finalize, type Observable } from 'rxjs';
import { ApiError } from '../common/errors/api-error.js';
import type { AuthenticatedRequest } from '../common/auth/auth-user.js';
import { UPLOAD_CONCURRENCY } from './auctions.constants.js';

@Injectable()
export class UploadSlotInterceptor implements NestInterceptor {
  private readonly uploading = new Set<string>();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const userId = context.switchToHttp().getRequest<AuthenticatedRequest>().user?.id;
    if (userId === undefined) {
      throw new ApiError('UNAUTHENTICATED');
    }
    if (this.uploading.size >= UPLOAD_CONCURRENCY || this.uploading.has(userId)) {
      throw new ApiError('SERVICE_BUSY');
    }
    this.uploading.add(userId);
    return next.handle().pipe(finalize(() => this.uploading.delete(userId)));
  }
}
