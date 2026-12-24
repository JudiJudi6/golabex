import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, Subject } from 'rxjs';
import { UploadSlotInterceptor } from './upload-slot.interceptor.js';

describe('UploadSlotInterceptor', () => {
  const context = {} as ExecutionContext;

  it('VE24 admits two uploads at a time, refuses a third with SERVICE_BUSY and frees the slot afterwards', async () => {
    const interceptor = new UploadSlotInterceptor();
    const running = [new Subject<string>(), new Subject<string>()];
    const results = running.map((subject) => lastValueFrom(interceptor.intercept(context, { handle: () => subject } as CallHandler)));
    expect(() => interceptor.intercept(context, { handle: () => new Subject() } as CallHandler)).toThrow(
      expect.objectContaining({ code: 'SERVICE_BUSY' }) as Error,
    );
    running[0]?.next('done');
    running[0]?.complete();
    running[1]?.error(new Error('upload failed'));
    await expect(results[0]).resolves.toBe('done');
    await expect(results[1]).rejects.toThrow('upload failed');
    const third = new Subject<string>();
    const admitted = lastValueFrom(interceptor.intercept(context, { handle: () => third } as CallHandler));
    third.next('ok');
    third.complete();
    await expect(admitted).resolves.toBe('ok');
  });
});
