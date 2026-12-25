'use client';

import { useState } from 'react';
import { ListFailure } from '@/components/admin-list';
import { Button, Dialog, Pagination } from '@/components/ui';
import { api } from '@/lib/api-client';
import { type Bid, HISTORY_PREVIEW } from '@/lib/bidding';
import { formatBidTime } from '@/lib/format';
import { pageCount, PAGE_SIZE } from '@/lib/list-query';
import { formatPln } from '@/lib/money';
import { usePagedList } from '@/lib/use-paged-list';

type RowsProps = { bids: readonly Bid[]; myAlias: string | null; nowMs: number; flashAmount?: number | null };

function BidRows({ bids, myAlias, nowMs, flashAmount = null }: RowsProps) {
  return (
    <ol className="flex flex-col">
      {bids.map((bid) => {
        const mine = bid.bidderAlias === myAlias;
        return (
          <li
            key={bid.amount}
            className={`grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-3 border-t border-border py-2 text-sm first:border-t-0 ${
              bid.amount === flashAmount ? 'motion-safe:animate-bid-flash' : ''
            }`}
          >
            <span className={mine ? 'font-semibold' : 'text-muted'}>{mine ? 'You' : bid.bidderAlias}</span>
            <span className="font-medium tabular-nums">{formatPln(bid.amount)}</span>
            <time dateTime={bid.createdAt} className="text-muted tabular-nums">
              {formatBidTime(bid.createdAt, nowMs)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

function AllBids({ auctionId, myAlias, nowMs }: { auctionId: string; myAlias: string | null; nowMs: number }) {
  const [page, setPage] = useState(1);
  const list = usePagedList<Bid>(`/auctions/${encodeURIComponent(auctionId)}/bids?page=${page}`, api.getWithOptionalSession);

  if (list.failure !== null) {
    return <ListFailure failure={list.failure} onRetry={list.refresh} />;
  }
  if (list.data === null) {
    return <p role="status">Loading…</p>;
  }
  return (
    <>
      <BidRows bids={list.data.items} myAlias={myAlias} nowMs={nowMs} />
      <Pagination page={page} pageCount={pageCount(list.data.total, PAGE_SIZE)} onPage={setPage} />
    </>
  );
}

type BidHistoryProps = {
  auctionId: string;
  bids: Bid[] | null;
  failed: boolean;
  bidCount: number;
  myAlias: string | null;
  nowMs: number;
  flashAmount: number | null;
  emptyText: string;
  onRetry: () => void;
};

export function BidHistory({ auctionId, bids, failed, bidCount, myAlias, nowMs, flashAmount, emptyText, onRetry }: BidHistoryProps) {
  const [open, setOpen] = useState(false);

  return (
    <section aria-labelledby="bid-history" className="flex flex-col gap-2 border-t border-border pt-3">
      <h2 id="bid-history" className="font-semibold">
        Bid history
      </h2>
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm">Couldn&apos;t load the bid history.</p>
          <Button type="button" variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : bids === null ? (
        <div aria-hidden="true" className="flex flex-col gap-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-5 rounded bg-primary-soft motion-safe:animate-pulse" />
          ))}
        </div>
      ) : bids.length === 0 ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <BidRows bids={bids} myAlias={myAlias} nowMs={nowMs} flashAmount={flashAmount} />
      )}
      {bidCount > HISTORY_PREVIEW ? (
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          Show all {bidCount} bids
        </Button>
      ) : null}
      <Dialog open={open} title="Bid history" onClose={() => setOpen(false)}>
        <AllBids auctionId={auctionId} myAlias={myAlias} nowMs={nowMs} />
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          Close
        </Button>
      </Dialog>
    </section>
  );
}
