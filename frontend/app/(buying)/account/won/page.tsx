'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef } from 'react';
import { ListFailure } from '@/components/admin-list';
import { PayButton, PayHint } from '@/components/pay-button';
import { RequireRole } from '@/components/require-role';
import { Button, ButtonLink, Notice, Pagination, StatusBadge } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage } from '@/lib/list-query';
import { formatPln } from '@/lib/money';
import { closedNote, formatDueIn, isPayable, paymentPhase, type PaymentReturn, WON_PATH, type WonAuction } from '@/lib/payments';
import { useExistingPage } from '@/lib/use-existing-page';
import { useNow } from '@/lib/use-now';
import { usePagedList } from '@/lib/use-paged-list';
import { usePaymentReturn } from '@/lib/use-payment-return';

const MINUTE_MS = 60_000;

function ReturnNotice({ state, onCheckAgain }: { state: PaymentReturn; onCheckAgain: () => void }) {
  const { view, payment } = state;
  const reference = payment === null ? '' : ` Reference: ${payment.id}.`;
  switch (view) {
    case 'checking':
      return <Notice tone="info">Payment processing. This usually takes a few seconds.</Notice>;
    case 'slow':
      return (
        <div className="flex flex-col items-start gap-3">
          <Notice tone="info">Still processing. Stripe hasn&apos;t confirmed the payment yet.{reference}</Notice>
          <Button type="button" variant="secondary" onClick={onCheckAgain}>
            Check again
          </Button>
        </div>
      );
    case 'received':
      return payment === null ? null : <Notice tone="success">Payment received. You paid {formatPln(payment.amount)}.</Notice>;
    case 'closed':
      return <Notice tone="error">The payment window closed before Stripe confirmed the payment.{reference}</Notice>;
    default:
      return null;
  }
}

function PaymentState({ won, nowMs, waiting, onStale }: { won: WonAuction; nowMs: number; waiting: boolean; onStale: () => void }) {
  const { payment } = won;
  const phase = paymentPhase(payment, nowMs);
  if (phase === 'paid') {
    return (
      <>
        <StatusBadge tone="success">Paid</StatusBadge>
        {payment.paidAt === null ? null : <p className="text-sm text-muted">Paid on {formatDateTime(payment.paidAt)}</p>}
        {won.auctionBlocked ? <p className="text-sm text-muted">A moderator has since removed this auction.</p> : null}
      </>
    );
  }
  if (won.auctionBlocked) {
    return (
      <>
        <StatusBadge tone="danger">Cancelled</StatusBadge>
        <p className="text-sm text-muted">A moderator removed this auction. The sale is cancelled.</p>
      </>
    );
  }
  if (phase === 'closed') {
    return (
      <>
        <StatusBadge tone="danger">Unpaid</StatusBadge>
        <p className="text-sm text-muted">{closedNote(payment, nowMs)}</p>
      </>
    );
  }
  if (waiting) {
    return <StatusBadge tone="warning">Processing</StatusBadge>;
  }
  return (
    <>
      <StatusBadge tone="warning">Awaiting payment</StatusBadge>
      <p className="text-sm text-muted">
        Pay by {formatDateTime(payment.dueAt)}{' '}
        <span className="whitespace-nowrap font-medium text-warning">({formatDueIn(payment.dueAt, nowMs)})</span>
      </p>
      <PayButton auctionId={won.auctionId} label={`Pay now for ${won.title}`} onStale={onStale}>
        Pay now
      </PayButton>
    </>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {[1, 2, 3].map((row) => (
        <div key={row} className="h-20 rounded-[var(--radius-card)] bg-primary-soft motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

function WonAuctions() {
  const router = useRouter();
  const params = useSearchParams();
  const page = parsePage(params.get('page'));
  const returnedFor = params.get('paid');
  const pathFor = (next: number) => `${WON_PATH}${listQuery({ page: next })}`;
  const { data, failure, refresh } = usePagedList<WonAuction>(pathFor(page));
  const { state, waiting, checkAgain } = usePaymentReturn(returnedFor, refresh);
  const now = useNow(MINUTE_MS);
  const notice = useRef<HTMLDivElement>(null);

  useExistingPage(data, page, pathFor);

  const checkAgainFromNotice = () => {
    notice.current?.focus();
    checkAgain();
  };

  const canPay = data?.items.some((won) => isPayable(won, now) && !(waiting && won.auctionId === returnedFor));

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Won auctions</h1>
      <div ref={notice} tabIndex={-1} role="status">
        {state === null ? null : <ReturnNotice state={state} onCheckAgain={checkAgainFromNotice} />}
      </div>
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 auction' : `${data.total} auctions`}
      </p>
      {failure !== null ? (
        <ListFailure failure={failure} onRetry={refresh} />
      ) : data === null ? (
        <ListSkeleton />
      ) : data.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-border bg-surface px-4 py-8 text-muted">
          You haven&apos;t won an auction yet.
          <ButtonLink href="/">Browse auctions</ButtonLink>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
          {data.items.map((won) => (
            <li key={won.auctionId} className="flex flex-col gap-3 p-4 sm:flex-row sm:justify-between sm:gap-6">
              <div className="min-w-0">
                {won.auctionBlocked ? (
                  <span className="line-clamp-2 break-words font-medium">{won.title}</span>
                ) : (
                  <Link
                    href={`/auctions/${encodeURIComponent(won.auctionId)}`}
                    className="line-clamp-2 break-words font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
                  >
                    {won.title}
                  </Link>
                )}
                <p className="tabular-nums">{formatPln(won.finalPrice)}</p>
              </div>
              <div className="flex flex-col items-start gap-2 sm:w-72 sm:shrink-0">
                <PaymentState won={won} nowMs={now} waiting={waiting && won.auctionId === returnedFor} onStale={refresh} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {canPay === true ? <PayHint /> : null}
      {data === null ? null : (
        <Pagination page={page} pageCount={pageCount(data.total, PAGE_SIZE)} onPage={(next) => router.replace(pathFor(next))} />
      )}
    </section>
  );
}

export default function WonAuctionsPage() {
  return (
    <RequireRole roles={['BUYER', 'BREEDER']}>
      <Suspense>
        <WonAuctions />
      </Suspense>
    </RequireRole>
  );
}
