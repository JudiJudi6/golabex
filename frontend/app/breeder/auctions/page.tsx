'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
import { AuctionCell } from '@/components/auction-cell';
import { AuctionStatusBadge } from '@/components/auction-photo';
import { Button, ButtonLink, Notice, Pagination, SelectField, TableScroll, TableSkeleton } from '@/components/ui';
import { AUCTION_STATUS_LABELS, AUCTION_STATUSES, type AuctionStatus, editLock, type OwnAuction } from '@/lib/auctions';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage, pickAllowed } from '@/lib/list-query';
import { formatPln } from '@/lib/money';
import { saleNote } from '@/lib/payments';
import { useDoneNotice } from '@/lib/use-done-notice';
import { useNow } from '@/lib/use-now';
import { useExistingPage } from '@/lib/use-existing-page';
import { usePagedList } from '@/lib/use-paged-list';
import { formValues } from '@/lib/use-submit';

const BASE = '/breeder/auctions';
const NEW_AUCTION = `${BASE}/new`;
const COLUMNS = 6;
const STATUS_OPTIONS = [
  { value: '', label: 'Any status' },
  ...AUCTION_STATUSES.map((status) => ({ value: status, label: AUCTION_STATUS_LABELS[status] })),
];

function AuctionRow({ auction, nowMs }: { auction: OwnAuction; nowMs: number }) {
  const path = encodeURIComponent(auction.id);
  const editable = editLock(auction, nowMs) === null;
  const note = auction.payment === null ? null : saleNote(auction.payment);
  return (
    <tr className="border-t border-border">
      <td className={TD}>
        <AuctionCell auction={auction} linked />
      </td>
      <td className={TD}>
        <AuctionStatusBadge auction={auction} nowMs={nowMs} />
        {note === null ? null : <p className="mt-1 whitespace-nowrap text-sm text-muted">{note}</p>}
      </td>
      <td className={`${TD} whitespace-nowrap tabular-nums`}>{formatPln(auction.currentPrice)}</td>
      <td className={`${TD} tabular-nums`}>{auction.bidCount}</td>
      <td className={`${TD} whitespace-nowrap text-sm/6 tabular-nums`}>
        {auction.endsAt === null
          ? 'Not published'
          : auction.status === 'BLOCKED' || auction.status === 'CANCELLED'
            ? '-'
            : formatDateTime(auction.endsAt)}
      </td>
      <td className={TD}>
        <ButtonLink
          variant="secondary"
          href={editable ? `${BASE}/${path}/edit` : `/auctions/${path}`}
          aria-label={`${editable ? 'Edit' : 'View'} ${auction.title}`}
        >
          {editable ? 'Edit' : 'View'}
        </ButtonLink>
      </td>
    </tr>
  );
}

function MyAuctions() {
  const params = useSearchParams();
  const router = useRouter();
  const status = pickAllowed(params.get('status'), AUCTION_STATUSES);
  const page = parsePage(params.get('page'));
  const query = listQuery({ status, page });
  const list = usePagedList<OwnAuction>(`/account/auctions${query}`);
  const [notice, setNotice] = useDoneNotice(`${BASE}${query}`);
  const now = useNow();
  const data = list.data;

  function go(next: { status: AuctionStatus | null; page: number }) {
    setNotice(null);
    router.replace(`${BASE}${listQuery(next)}`);
  }

  useExistingPage(data, page, (next) => `${BASE}${listQuery({ status, page: next })}`);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">My auctions</h1>
        <ButtonLink href={NEW_AUCTION}>New auction</ButtonLink>
      </div>
      <form
        key={status ?? ''}
        onSubmit={(event) => {
          event.preventDefault();
          go({ status: pickAllowed(formValues(new FormData(event.currentTarget))['status'] ?? null, AUCTION_STATUSES), page: 1 });
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <SelectField label="Status" name="status" defaultValue={status ?? ''} options={STATUS_OPTIONS} />
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </form>
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 auction' : `${data.total} auctions`}
      </p>
      {notice === 'cancelled' ? <Notice tone="success">Auction cancelled.</Notice> : null}
      {list.failure !== null ? (
        <ListFailure failure={list.failure} onRetry={list.refresh} />
      ) : (
        <TableScroll label="My auctions">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">My auctions</caption>
            <thead>
              <tr>
                <th scope="col" className={`${TH} min-w-64`}>Auction</th>
                <th scope="col" className={TH}>Status</th>
                <th scope="col" className={TH}>Price</th>
                <th scope="col" className={TH}>Bids</th>
                <th scope="col" className={TH}>Ends</th>
                <th scope="col" className={TH}>Action</th>
              </tr>
            </thead>
            {data === null ? (
              <TableSkeleton columns={COLUMNS} />
            ) : data.items.length === 0 ? (
              <EmptyRow columns={COLUMNS}>
                <span className="flex flex-col items-center gap-3">
                  {status === null ? 'List your first pigeon' : 'No auctions with this status.'}
                  {status === null ? (
                    <ButtonLink href={NEW_AUCTION}>New auction</ButtonLink>
                  ) : (
                    <Button type="button" variant="secondary" onClick={() => go({ status: null, page: 1 })}>
                      Show all
                    </Button>
                  )}
                </span>
              </EmptyRow>
            ) : (
              <tbody>
                {data.items.map((auction) => (
                  <AuctionRow key={auction.id} auction={auction} nowMs={now} />
                ))}
              </tbody>
            )}
          </table>
        </TableScroll>
      )}
      {data === null ? null : (
        <Pagination page={page} pageCount={pageCount(data.total, PAGE_SIZE)} onPage={(next) => go({ status, page: next })} />
      )}
    </section>
  );
}

export default function MyAuctionsPage() {
  return (
    <Suspense>
      <MyAuctions />
    </Suspense>
  );
}
