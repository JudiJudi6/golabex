import { PayButton, PayHint } from '@/components/pay-button';
import { Notice } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import { formatPln } from '@/lib/money';
import { closedNote, formatDueIn, type MyPayment, paymentPhase } from '@/lib/payments';

type WinnerBlockProps = { auctionId: string; payment: MyPayment; nowMs: number; cancelled: boolean; onStale: () => void };

export function WinnerBlock({ auctionId, payment, nowMs, cancelled, onStale }: WinnerBlockProps) {
  const phase = paymentPhase(payment, nowMs);

  return (
    <section aria-labelledby="winner" className="flex flex-col gap-3 border-t border-border pt-3">
      <h2 id="winner" className="font-semibold">
        You won this auction.
      </h2>
      {phase === 'paid' ? (
        <Notice tone="success">You paid {formatPln(payment.amount)}. Handover is arranged outside GołąbEx.</Notice>
      ) : phase === 'closed' ? (
        <p>{closedNote(payment, nowMs)}</p>
      ) : (
        <>
          {cancelled ? <Notice tone="info">Payment not completed. You can try again until {formatDateTime(payment.dueAt)}.</Notice> : null}
          <p>
            Pay by <time dateTime={payment.dueAt}>{formatDateTime(payment.dueAt)}</time>{' '}
            <span className="whitespace-nowrap font-medium text-warning">({formatDueIn(payment.dueAt, nowMs)})</span>
          </p>
          <PayButton auctionId={auctionId} onStale={onStale}>
            Pay {formatPln(payment.amount)}
          </PayButton>
          <PayHint />
        </>
      )}
    </section>
  );
}
