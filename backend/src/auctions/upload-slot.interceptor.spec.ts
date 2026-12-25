import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, Subject } from 'rxjs';
import { UploadSlotInterceptor } from './upload-slot.interceptor.js';

describe('UploadSlotInterceptor', () => {
  const asUser = (id?: string) =>
    ({ switchToHttp: () => ({ getRequest: () => ({ user: id === undefined ? undefined : { id } }) }) }) as unknown as ExecutionContext;
  const handler = (subject: Subject<string>) => ({ handle: () => subject }) as CallHandler;
  const refusal = (code: string) => expect.objectContaining({ code }) as Error;

  it('VE24 admits two uploads at a time, refuses a third with SERVICE_BUSY and frees the slot afterwards', async () => {
    const interceptor = new UploadSlotInterceptor();
    const running = [new Subject<string>(), new Subject<string>()];
    const results = running.map((subject, index) => lastValueFrom(interceptor.intercept(asUser(`user-${index}`), handler(subject))));
    expect(() => interceptor.intercept(asUser('user-2'), handler(new Subject()))).toThrow(refusal('SERVICE_BUSY'));
    running[0]?.next('done');
    running[0]?.complete();
    running[1]?.error(new Error('upload failed'));
    await expect(results[0]).resolves.toBe('done');
    await expect(results[1]).rejects.toThrow('upload failed');
    const third = new Subject<string>();
    const admitted = lastValueFrom(interceptor.intercept(asUser('user-1'), handler(third)));
    third.next('ok');
    third.complete();
    await expect(admitted).resolves.toBe('ok');
  });

  it('VE24 gives one user a single slot, so the other slot stays free for someone else', () => {
    const interceptor = new UploadSlotInterceptor();
    interceptor.intercept(asUser('slow'), handler(new Subject())).subscribe();
    expect(() => interceptor.intercept(asUser('slow'), handler(new Subject()))).toThrow(refusal('SERVICE_BUSY'));
    expect(() => interceptor.intercept(asUser('other'), handler(new Subject()))).not.toThrow();
  });

  it('VE24 refuses a request without a user', () => {
    expect(() => new UploadSlotInterceptor().intercept(asUser(), handler(new Subject()))).toThrow(refusal('UNAUTHENTICATED'));
  });
});
