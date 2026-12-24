'use client';

import Link from 'next/link';
import { useId } from 'react';
import { AuctionImage } from '@/components/auction-photo';
import { formatTimeLeft } from '@/lib/auction-time';
import { type AuctionSummary, BREED_LABELS, displayStatus, SEX_LABELS } from '@/lib/auctions';
import { formatPln } from '@/lib/money';

export function bidCountText(count: number, zero: string): string {
  return count === 0 ? zero : count === 1 ? '1 bid' : `${count} bids`;
}

function priceLabel(auction: AuctionSummary, ended: boolean): string {
  if (auction.bidCount === 0) {
    return 'Starting price';
  }
  return ended ? 'Final price' : 'Current price';
}

export function AuctionCard({ auction, nowMs }: { auction: AuctionSummary; nowMs: number }) {
  const titleId = useId();
  const detailsId = useId();
  const status = displayStatus(auction, nowMs);
  const live = status.label === 'Live';
  const timeLeft = auction.endsAt === null ? null : formatTimeLeft(auction.endsAt, nowMs);
  const timing = live ? (timeLeft ?? 'Ending…') : status.label;
  const bids = bidCountText(auction.bidCount, live ? 'No bids yet' : 'No bids');

  return (
    <Link
      href={`/auctions/${encodeURIComponent(auction.id)}`}
      aria-labelledby={titleId}
      aria-describedby={detailsId}
      className="flex w-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface hover:border-primary"
    >
      <AuctionImage src={auction.coverPhotoUrl} alt="" />
      <div className="flex flex-col gap-1 p-3">
        <h2 id={titleId} className="line-clamp-2 break-words font-semibold">
          {auction.title}
        </h2>
        <div id={detailsId} className="flex flex-col gap-1">
          <p className="text-sm text-muted">
            {BREED_LABELS[auction.breed]} · {SEX_LABELS[auction.sex]} · {auction.hatchYear}
          </p>
          <p className="mt-1 text-sm text-muted">{priceLabel(auction, !live)}</p>
          <p className="text-xl font-semibold tabular-nums">{formatPln(auction.currentPrice)}</p>
          <p className="text-sm text-muted tabular-nums">
            {timing} · {bids}
          </p>
        </div>
      </div>
    </Link>
  );
}

export function AuctionCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
      <div className="aspect-[4/3] bg-primary-soft motion-safe:animate-pulse" />
      <div className="flex flex-col gap-2 p-3">
        <div className="h-4 w-3/4 rounded bg-primary-soft motion-safe:animate-pulse" />
        <div className="h-3 w-1/2 rounded bg-primary-soft motion-safe:animate-pulse" />
        <div className="h-5 w-1/3 rounded bg-primary-soft motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
