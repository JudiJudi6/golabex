import { ApiFailure } from './api-client';
import type { ErrorCodeName } from './error-messages';
import {
  checkoutAddress,
  checkoutFailurePlan,
  closedNote,
  formatDueIn,
  landingPath,
  type MyPayment,
  NOT_OPENED,
  paymentPhase,
  paymentReturn,
  paymentsToRemind,
  POLL_LIMIT_MS,
  saleNote,
  type WonAuction,
} from './payments';

const NOW = Date.parse('2026-12-25T12:00:00.000Z');
const HOUR = 3_600_000;
const inMs = (ms: number) => new Date(NOW + ms).toISOString();
const failure = (code: ErrorCodeName, requestId: string | null = null) => new ApiFailure(409, code, requestId);

const payment = (status: MyPayment['status'], id = 'p1'): MyPayment => ({ id, status, dueAt: inMs(HOUR), amount: 45_000 });
const won = (auctionId: string, dueInMs: number): WonAuction => ({
  auctionId,
  title: auctionId,
  finalPrice: 45_000,
  auctionBlocked: false,
  payment: { id: `p-${auctionId}`, status: 'PENDING', dueAt: inMs(dueInMs), paidAt: null },
});

describe('checkoutAddress', () => {
  it('VX24 lets the browser go only to the Stripe checkout host over https', () => {
    const stripe = 'https://checkout.stripe.com/c/pay/cs_test_1#fragment';
    expect(checkoutAddress(stripe)).toBe(stripe);
  });

  it.each([
    'http://checkout.stripe.com/c/pay/1',
    'https://checkout.stripe.com.evil.example/c/pay/1',
    'https://evil.example/checkout.stripe.com',
    'https://checkout.stripe.com@evil.example/',
    'https://user:secret@checkout.stripe.com/',
    'https://checkout.stripe.com:8443/',
    'javascript:alert(1)//checkout.stripe.com',
    '//checkout.stripe.com/c/pay/1',
    '',
    undefined,
    null,
  ])('VX24 refuses %s', (url) => {
    expect(checkoutAddress(url)).toBeNull();
  });
});

describe('paymentPhase', () => {
  it('offers payment only before the deadline', () => {
    expect(paymentPhase({ status: 'PENDING', dueAt: inMs(1) }, NOW)).toBe('due');
    expect(paymentPhase({ status: 'PENDING', dueAt: inMs(0) }, NOW)).toBe('closed');
    expect(paymentPhase({ status: 'EXPIRED', dueAt: inMs(HOUR) }, NOW)).toBe('closed');
    expect(paymentPhase({ status: 'PAID', dueAt: inMs(-HOUR) }, NOW)).toBe('paid');
  });
});

describe('closedNote', () => {
  it('names the deadline only when it has passed', () => {
    const passed = { dueAt: inMs(-HOUR) };
    expect(closedNote({ ...passed, status: 'PENDING' }, NOW, 'Europe/Warsaw')).toBe('The payment window closed on 25 Dec 2026, 12:00 CET.');
    expect(closedNote({ ...passed, status: 'EXPIRED' }, NOW, 'Europe/Warsaw')).toBe('The payment window closed on 25 Dec 2026, 12:00 CET. The sale was cancelled.');
    expect(closedNote({ dueAt: inMs(HOUR), status: 'EXPIRED' }, NOW)).toBe('The sale was cancelled before the payment deadline.');
  });
});

describe('formatDueIn', () => {
  it.each([
    [72 * HOUR, '3 days left'],
    [48 * HOUR, '2 days left'],
    [48 * HOUR - 1, '47h 59m left'],
    [HOUR, '1h 0m left'],
    [HOUR - 1, '59m left'],
    [10, '1m left'],
    [-HOUR, '1m left'],
  ])('describes %i ms', (ms, text) => {
    expect(formatDueIn(inMs(ms), NOW)).toBe(text);
  });
});

describe('saleNote', () => {
  it('gives the seller the date that matters for the status', () => {
    expect(saleNote({ status: 'PENDING', dueAt: inMs(0), paidAt: null })).toMatch(/^Until 25 Dec 2026/);
    expect(saleNote({ status: 'PAID', dueAt: inMs(0), paidAt: inMs(-24 * HOUR) })).toMatch(/^On 24 Dec 2026/);
    expect(saleNote({ status: 'EXPIRED', dueAt: inMs(0), paidAt: null })).toBeNull();
  });
});

describe('checkoutFailurePlan', () => {
  it('reads the state again when the payment is no longer open', () => {
    expect(checkoutFailurePlan(failure('PAYMENT_NOT_PENDING')).next).toBe('reload');
    expect(checkoutFailurePlan(failure('NOT_FOUND')).next).toBe('reload');
  });

  it('sends an expired session to login', () => {
    expect(checkoutFailurePlan(failure('UNAUTHENTICATED')).next).toBe('login');
  });

  it('says that nothing was charged when the payment page did not open', () => {
    expect(checkoutFailurePlan(failure('PAYMENT_PROVIDER_UNAVAILABLE')).text).toContain("haven't been charged");
    const processing = checkoutFailurePlan(failure('PAYMENT_PROCESSING'));
    expect(processing.next).toBe('stay');
    expect(processing.text).toContain("Don't pay again");
    expect(checkoutFailurePlan(failure('INTERNAL_ERROR', 'req-1')).text).toBe(`${NOT_OPENED} Reference: req-1`);
    expect(checkoutFailurePlan(new TypeError('network')).text).toBe(NOT_OPENED);
  });
});

describe('paymentReturn', () => {
  it('VX25 confirms a payment only when the server says it is paid', () => {
    expect(paymentReturn(null, payment('PENDING'), 0).view).toBe('checking');
    expect(paymentReturn(null, payment('PAID'), 0).view).toBe('received');
  });

  it('VX25 shows nothing for an auction that is not mine', () => {
    expect(paymentReturn(null, 'not-mine', 0)).toEqual({ view: 'hidden', payment: null });
  });

  it('keeps waiting through a failed read and gives up after a minute', () => {
    const known = payment('PENDING');
    expect(paymentReturn(known, 'unreadable', 1000)).toEqual({ view: 'checking', payment: known });
    expect(paymentReturn(known, 'unreadable', POLL_LIMIT_MS)).toEqual({ view: 'slow', payment: known });
    expect(paymentReturn(null, payment('EXPIRED'), 0).view).toBe('closed');
  });
});

describe('paymentsToRemind', () => {
  it('reminds about open payments except where they can be paid', () => {
    const one = [won('a1', HOUR)];
    expect(paymentsToRemind(one, '/', NOW)).toHaveLength(1);
    expect(paymentsToRemind(one, '/auctions/a1', NOW)).toEqual([]);
    expect(paymentsToRemind(one, '/account/won', NOW)).toEqual([]);
    expect(paymentsToRemind([...one, won('a2', HOUR)], '/auctions/a1', NOW)).toHaveLength(2);
  });

  it('does not ask to pay for an auction a moderator removed', () => {
    expect(paymentsToRemind([{ ...won('a1', HOUR), auctionBlocked: true }], '/', NOW)).toEqual([]);
  });

  it('stops after the deadline', () => {
    expect(paymentsToRemind([won('a1', -1)], '/', NOW)).toEqual([]);
  });
});

describe('landingPath', () => {
  const read = (total: number) => jest.fn(() => Promise.resolve({ total }));

  it('takes a buyer with an open payment to the won auctions', async () => {
    await expect(landingPath('/', { role: 'BUYER' }, read(1))).resolves.toBe('/account/won');
    await expect(landingPath('/', { role: 'BUYER' }, read(0))).resolves.toBe('/');
  });

  it('keeps an explicit target and asks nothing for administrators', async () => {
    const asked = read(1);
    await expect(landingPath('/auctions/1', { role: 'BUYER' }, asked)).resolves.toBe('/auctions/1');
    await expect(landingPath('/', { role: 'ADMIN' }, asked)).resolves.toBe('/');
    expect(asked).not.toHaveBeenCalled();
  });

  it('does not hold up the login when the check fails', async () => {
    await expect(landingPath('/', { role: 'BREEDER' }, () => Promise.reject(new Error('offline')))).resolves.toBe('/');
  });
});
