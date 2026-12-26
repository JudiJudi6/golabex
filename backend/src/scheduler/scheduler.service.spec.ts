import type { AuctionClosingService } from '../payments/auction-closing.service.js';
import type { PaymentExpiryService } from '../payments/payment-expiry.service.js';
import type { SecurityAlertsService } from '../security-events/security-alerts.service.js';
import { CLOSE_AUCTIONS_INTERVAL_MS, EXPIRE_PAYMENTS_INTERVAL_MS, SEND_ALERTS_INTERVAL_MS } from './scheduler.constants.js';
import { SchedulerService } from './scheduler.service.js';

describe('SchedulerService', () => {
  const closeExpired = jest.fn<Promise<void>, []>();
  const expireUnpaid = jest.fn<Promise<void>, []>();
  const sendPending = jest.fn<Promise<void>, []>();
  let scheduler: SchedulerService;

  beforeEach(() => {
    jest.useFakeTimers();
    closeExpired.mockReset().mockResolvedValue(undefined);
    expireUnpaid.mockReset().mockResolvedValue(undefined);
    sendPending.mockReset().mockResolvedValue(undefined);
    scheduler = new SchedulerService(
      { closeExpired } as unknown as AuctionClosingService,
      { expireUnpaid } as unknown as PaymentExpiryService,
      { sendPending } as unknown as SecurityAlertsService,
    );
    jest.spyOn(scheduler['logger'], 'error').mockReturnValue(undefined);
  });

  afterEach(async () => {
    await scheduler.onModuleDestroy();
    jest.useRealTimers();
  });

  it('VE02 does nothing until it is started and then runs at once', async () => {
    await jest.advanceTimersByTimeAsync(CLOSE_AUCTIONS_INTERVAL_MS * 2);
    expect(closeExpired).not.toHaveBeenCalled();
    scheduler.start();
    expect(closeExpired).toHaveBeenCalledTimes(1);
  });

  it('VE02 never starts a pass before the previous one ended', async () => {
    let finish = (): void => undefined;
    closeExpired.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    scheduler.start();
    await jest.advanceTimersByTimeAsync(CLOSE_AUCTIONS_INTERVAL_MS * 5);
    expect(closeExpired).toHaveBeenCalledTimes(1);
    finish();
    await jest.advanceTimersByTimeAsync(CLOSE_AUCTIONS_INTERVAL_MS);
    expect(closeExpired).toHaveBeenCalledTimes(2);
  });

  it('VE02 keeps running after a failed pass', async () => {
    closeExpired.mockRejectedValueOnce(new Error('database is down'));
    scheduler.start();
    await jest.advanceTimersByTimeAsync(CLOSE_AUCTIONS_INTERVAL_MS);
    expect(closeExpired).toHaveBeenCalledTimes(2);
  });

  it('VE23 expires payments every five minutes, also while closing auctions hangs', async () => {
    let finish = (): void => undefined;
    closeExpired.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    scheduler.start();
    await jest.advanceTimersByTimeAsync(EXPIRE_PAYMENTS_INTERVAL_MS);
    expect(expireUnpaid).toHaveBeenCalledTimes(2);
    finish();
  });

  it('VE43 looks for security alerts every 30 seconds, also while closing auctions hangs', async () => {
    let finish = (): void => undefined;
    closeExpired.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    scheduler.start();
    await jest.advanceTimersByTimeAsync(SEND_ALERTS_INTERVAL_MS);
    expect(sendPending).toHaveBeenCalledTimes(2);
    finish();
  });

  it('VE02 waits for the running pass on shutdown and starts no other', async () => {
    let finish = (): void => undefined;
    closeExpired.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    scheduler.start();
    let stopped = false;
    const shutdown = scheduler.onModuleDestroy().then(() => (stopped = true));
    await jest.advanceTimersByTimeAsync(CLOSE_AUCTIONS_INTERVAL_MS);
    expect(stopped).toBe(false);
    finish();
    await shutdown;
    await jest.advanceTimersByTimeAsync(CLOSE_AUCTIONS_INTERVAL_MS * 2);
    expect(closeExpired).toHaveBeenCalledTimes(1);
  });
});
