'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
import { AuctionCell } from '@/components/auction-cell';
import { AuctionStatusBadge } from '@/components/auction-photo';
import { Button, ButtonLink, Pagination, SelectField, TableScroll, TableSkeleton, TextField } from '@/components/ui';
import { type AdminAuction, AUCTION_STATUS_LABELS, AUCTION_STATUSES, type AuctionStatus } from '@/lib/auctions';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage, pickAllowed, SEARCH_MAX_LENGTH, searchTerm } from '@/lib/list-query';
import { formatPln } from '@/lib/money';
import { useNow } from '@/lib/use-now';
import { usePagedList } from '@/lib/use-paged-list';
import { formValues } from '@/lib/use-submit';

const BASE = '/admin/auctions';
const COLUMNS = 7;
const STATUS_OPTIONS = [
  { value: '', label: 'Any status' },
  ...AUCTION_STATUSES.map((status) => ({ value: status, label: AUCTION_STATUS_LABELS[status] })),
];

type Filters = { q: string; status: AuctionStatus | null; page: number };

function useFilters(): Filters {
  const params = useSearchParams();
  return {
    q: searchTerm(params.get('q')),
    status: pickAllowed(params.get('status'), AUCTION_STATUSES),
    page: parsePage(params.get('page')),
  };
}

function AuctionRow({ auction, nowMs }: { auction: AdminAuction; nowMs: number }) {
  return (
    <tr className="border-t border-border">
      <td className={TD}>
        <AuctionCell auction={auction} linked={auction.status !== 'DRAFT'} ringNumber={auction.ringNumber} />
      </td>
      <td className={`${TD} break-words`}>{auction.seller.displayName}</td>
      <td className={TD}>
        <AuctionStatusBadge auction={auction} nowMs={nowMs} />
        {auction.blockedReason === null ? null : (
          <span title={auction.blockedReason} className="mt-1 block max-w-40 truncate text-sm text-muted">
            {auction.blockedReason}
          </span>
        )}
      </td>
      <td className={`${TD} whitespace-nowrap tabular-nums`}>{formatPln(auction.currentPrice)}</td>
      <td className={`${TD} tabular-nums`}>{auction.bidCount}</td>
      <td className={`${TD} whitespace-nowrap text-sm tabular-nums`}>{formatDateTime(auction.createdAt)}</td>
      <td className={TD}>
        <ButtonLink variant="secondary" href={`${BASE}/${encodeURIComponent(auction.id)}`} aria-label={`History of ${auction.title}`}>
          History
        </ButtonLink>
      </td>
    </tr>
  );
}

function AuctionsContent() {
  const filters = useFilters();
  const router = useRouter();
  const list = usePagedList<AdminAuction>(`${BASE}${listQuery(filters)}`);
  const now = useNow();
  const data = list.data;
  const filtered = filters.q !== '' || filters.status !== null;

  const go = (next: Filters) => router.replace(`${BASE}${listQuery(next)}`);

  useEffect(() => {
    if (data !== null && data.items.length === 0 && filters.page > 1) {
      const last = pageCount(data.total, PAGE_SIZE);
      router.replace(`${BASE}${listQuery({ ...filters, page: Math.min(filters.page - 1, last) })}`);
    }
  }, [data, filters, router]);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Auctions</h1>
      <form
        role="search"
        key={`${filters.q}|${filters.status}`}
        onSubmit={(event) => {
          event.preventDefault();
          const values = formValues(new FormData(event.currentTarget));
          go({ q: searchTerm(values['q'] ?? null), status: pickAllowed(values['status'] ?? null, AUCTION_STATUSES), page: 1 });
        }}
        className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_14rem_auto] md:items-end"
      >
        <TextField label="Search" name="q" type="search" defaultValue={filters.q} maxLength={SEARCH_MAX_LENGTH} placeholder="Title or ring number" />
        <SelectField label="Status" name="status" defaultValue={filters.status ?? ''} options={STATUS_OPTIONS} />
        <Button type="submit">Search</Button>
      </form>
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 auction' : `${data.total} auctions`}
      </p>
      {list.failure !== null ? (
        <ListFailure failure={list.failure} onRetry={list.refresh} />
      ) : (
        <TableScroll label="Auctions">
          <table className="w-full min-w-[960px] border-collapse">
            <caption className="sr-only">Auctions</caption>
            <thead>
              <tr>
                <th scope="col" className={`${TH} min-w-64`}>Auction</th>
                <th scope="col" className={TH}>Seller</th>
                <th scope="col" className={TH}>Status</th>
                <th scope="col" className={TH}>Price</th>
                <th scope="col" className={TH}>Bids</th>
                <th scope="col" className={TH}>Created</th>
                <th scope="col" className={TH}>Action</th>
              </tr>
            </thead>
            {data === null ? (
              <TableSkeleton columns={COLUMNS} />
            ) : data.items.length === 0 ? (
              <EmptyRow columns={COLUMNS}>
                {filtered ? (
                  <span className="flex flex-col items-center gap-3">
                    No auctions match.
                    <Button type="button" variant="secondary" onClick={() => go({ q: '', status: null, page: 1 })}>
                      Clear filters
                    </Button>
                  </span>
                ) : (
                  'No auctions yet.'
                )}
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
        <Pagination page={filters.page} pageCount={pageCount(data.total, PAGE_SIZE)} onPage={(page) => go({ ...filters, page })} />
      )}
    </section>
  );
}

export default function AdminAuctionsPage() {
  return (
    <Suspense>
      <AuctionsContent />
    </Suspense>
  );
}
