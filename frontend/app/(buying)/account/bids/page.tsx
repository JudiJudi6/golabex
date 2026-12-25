'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
import { RequireRole } from '@/components/require-role';
import { ButtonLink, Pagination, StatusBadge, TableScroll, TableSkeleton } from '@/components/ui';
import { isAuctionVisible, type OwnBid, ownBidResult } from '@/lib/bidding';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage } from '@/lib/list-query';
import { formatPln } from '@/lib/money';
import { useExistingPage } from '@/lib/use-existing-page';
import { usePagedList } from '@/lib/use-paged-list';

const BASE = '/account/bids';
const COLUMNS = 4;

function BidRow({ bid }: { bid: OwnBid }) {
  const result = ownBidResult(bid);
  return (
    <tr className="border-t border-border">
      <td className={TD}>
        {isAuctionVisible(bid.auctionStatus) ? (
          <Link
            href={`/auctions/${encodeURIComponent(bid.auctionId)}`}
            className="line-clamp-2 break-words font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
          >
            {bid.auctionTitle}
          </Link>
        ) : (
          <span className="line-clamp-2 break-words font-medium">{bid.auctionTitle}</span>
        )}
      </td>
      <td className={`${TD} whitespace-nowrap tabular-nums`}>{formatPln(bid.amount)}</td>
      <td className={`${TD} whitespace-nowrap text-sm tabular-nums`}>{formatDateTime(bid.createdAt)}</td>
      <td className={TD}>
        <StatusBadge tone={result.tone}>{result.label}</StatusBadge>
      </td>
    </tr>
  );
}

function MyBids() {
  const router = useRouter();
  const page = parsePage(useSearchParams().get('page'));
  const pathFor = (next: number) => `${BASE}${listQuery({ page: next })}`;
  const { data, failure, refresh } = usePagedList<OwnBid>(pathFor(page));

  useExistingPage(data, page, pathFor);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">My bids</h1>
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 bid' : `${data.total} bids`}
      </p>
      {failure !== null ? (
        <ListFailure failure={failure} onRetry={refresh} />
      ) : (
        <TableScroll label="My bids">
          <table className="w-full min-w-[640px] border-collapse">
            <caption className="sr-only">My bids</caption>
            <thead>
              <tr>
                <th scope="col" className={`${TH} min-w-56`}>Auction</th>
                <th scope="col" className={TH}>Your bid</th>
                <th scope="col" className={TH}>Placed</th>
                <th scope="col" className={TH}>Result</th>
              </tr>
            </thead>
            {data === null ? (
              <TableSkeleton columns={COLUMNS} />
            ) : data.items.length === 0 ? (
              <EmptyRow columns={COLUMNS}>
                <span className="flex flex-col items-center gap-3">
                  You haven&apos;t bid yet
                  <ButtonLink href="/">Browse auctions</ButtonLink>
                </span>
              </EmptyRow>
            ) : (
              <tbody>
                {data.items.map((bid) => (
                  <BidRow key={`${bid.auctionId}-${bid.amount}`} bid={bid} />
                ))}
              </tbody>
            )}
          </table>
        </TableScroll>
      )}
      {data === null ? null : (
        <Pagination page={page} pageCount={pageCount(data.total, PAGE_SIZE)} onPage={(next) => router.replace(pathFor(next))} />
      )}
    </section>
  );
}

export default function MyBidsPage() {
  return (
    <RequireRole roles={['BUYER', 'BREEDER']}>
      <Suspense>
        <MyBids />
      </Suspense>
    </RequireRole>
  );
}
