import { api, ApiFailure } from './api-client';
import type { Me } from './auth-context';
import { formatDateTime } from './format';
import type { Page } from './list-query';

export type PaymentStatus = 'PENDING' | 'PAID' | 'EXPIRED';
export type MyPayment = { id: string; status: PaymentStatus; dueAt: string; amount: number };
export type SalePayment = { status: PaymentStatus; dueAt: string; paidAt: string | null };
export type WonAuction = {
  auctionId: string;
  title: string;
  finalPrice: number;
  auctionBlocked: boolean;
  payment: SalePayment & { id: string };
};

export const WON_PATH = '/account/won';
export const DUE_PAYMENTS = '/account/won?status=PENDING';
export const POLL_INTERVAL_MS = 3000;
export const POLL_LIMIT_MS = 60_000;

const CHECKOUT_HOST = 'checkout.stripe.com';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function checkoutAddress(url: unknown): string | null {
  if (typeof url !== 'string' || !URL.canParse(url)) {
    return null;
  }
  const { protocol, host, username, password } = new URL(url);
  return protocol === 'https:' && host === CHECKOUT_HOST && username === '' && password === '' ? url : null;
}

export type PaymentPhase = 'due' | 'paid' | 'closed';

export function paymentPhase({ status, dueAt }: Pick<SalePayment, 'status' | 'dueAt'>, nowMs: number): PaymentPhase {
  if (status === 'PAID') {
    return 'paid';
  }
  return status === 'PENDING' && Date.parse(dueAt) > nowMs ? 'due' : 'closed';
}

export function isPayable({ auctionBlocked, payment }: Pick<WonAuction, 'auctionBlocked' | 'payment'>, nowMs: number): boolean {
  return !auctionBlocked && paymentPhase(payment, nowMs) === 'due';
}

export function closedNote({ status, dueAt }: Pick<SalePayment, 'status' | 'dueAt'>, nowMs: number, timeZone?: string): string {
  if (Date.parse(dueAt) > nowMs) {
    return 'The sale was cancelled before the payment deadline.';
  }
  const closed = `The payment window closed on ${formatDateTime(dueAt, timeZone)}.`;
  return status === 'EXPIRED' ? `${closed} The sale was cancelled.` : closed;
}

export function formatDueIn(dueAt: string, nowMs: number): string {
  const left = Math.max(Date.parse(dueAt) - nowMs, MINUTE_MS);
  if (left >= 2 * DAY_MS) {
    return `${Math.floor(left / DAY_MS)} days left`;
  }
  const minutes = Math.floor((left % HOUR_MS) / MINUTE_MS);
  return left >= HOUR_MS ? `${Math.floor(left / HOUR_MS)}h ${minutes}m left` : `${minutes}m left`;
}

export function saleNote({ status, dueAt, paidAt }: SalePayment): string | null {
  if (status === 'PENDING') {
    return `Until ${formatDateTime(dueAt)}`;
  }
  return status === 'PAID' && paidAt !== null ? `On ${formatDateTime(paidAt)}` : null;
}

export type CheckoutFailurePlan = { next: 'stay' | 'reload' | 'login'; text: string };

export const NOT_OPENED = "We couldn't open the payment page. You haven't been charged.";

export function checkoutFailurePlan(error: unknown): CheckoutFailurePlan {
  if (!(error instanceof ApiFailure)) {
    return { next: 'stay', text: NOT_OPENED };
  }
  switch (error.code) {
    case 'PAYMENT_NOT_PENDING':
    case 'NOT_FOUND':
      return { next: 'reload', text: 'This payment is no longer open.' };
    case 'PAYMENT_PROCESSING':
      return { next: 'stay', text: "We're confirming your payment. Don't pay again. This can take a few minutes." };
    case 'PAYMENT_WINDOW_CLOSING':
      return { next: 'stay', text: "It's too close to the deadline to start a payment." };
    case 'PAYMENT_PROVIDER_UNAVAILABLE':
      return { next: 'stay', text: "The payment provider is unavailable. You haven't been charged. Try again." };
    case 'UNAUTHENTICATED':
      return { next: 'login', text: error.message };
    case 'INTERNAL_ERROR':
      return { next: 'stay', text: error.requestId === null ? NOT_OPENED : `${NOT_OPENED} Reference: ${error.requestId}` };
    default:
      return { next: 'stay', text: error.message };
  }
}

export type PaymentReading = MyPayment | 'not-mine' | 'unreadable';
export type PaymentReturn = { view: 'hidden' | 'checking' | 'slow' | 'received' | 'closed'; payment: MyPayment | null };

export function paymentReturn(previous: MyPayment | null, reading: PaymentReading, elapsedMs: number): PaymentReturn {
  if (reading === 'not-mine') {
    return { view: 'hidden', payment: null };
  }
  const payment = reading === 'unreadable' ? previous : reading;
  if (payment?.status === 'PAID') {
    return { view: 'received', payment };
  }
  if (payment?.status === 'EXPIRED') {
    return { view: 'closed', payment };
  }
  return { view: elapsedMs < POLL_LIMIT_MS ? 'checking' : 'slow', payment };
}

export function paymentsToRemind(due: readonly WonAuction[], pathname: string, nowMs: number): WonAuction[] {
  const open = due.filter((won) => isPayable(won, nowMs));
  const [only] = open;
  if (pathname === WON_PATH || (open.length === 1 && only !== undefined && pathname === `/auctions/${only.auctionId}`)) {
    return [];
  }
  return open;
}

export async function landingPath(
  next: string,
  me: Pick<Me, 'role'> | null,
  read: (path: string) => Promise<Pick<Page<WonAuction>, 'total'>> = api.get,
): Promise<string> {
  if (next !== '/' || me === null || me.role === 'ADMIN') {
    return next;
  }
  const due = await read(DUE_PAYMENTS).catch(() => null);
  return due !== null && due.total > 0 ? WON_PATH : next;
}
