'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { CancelAction, PublishAction } from '@/components/auction-actions';
import { bidCountText } from '@/components/auction-card';
import { AuctionStatusBadge } from '@/components/auction-photo';
import { Gallery } from '@/components/gallery';
import { Button, FailureNotice, Notice } from '@/components/ui';
import { AuctionUnavailable } from '@/components/unavailable';
import type { ApiFailure } from '@/lib/api-client';
import { formatTimeLeft } from '@/lib/auction-time';
import { type AuctionDetail, BREED_LABELS, displayStatus, editLock, SEX_LABELS } from '@/lib/auctions';
import { useAuth } from '@/lib/auth-context';
import { doneKey } from '@/lib/done-notice';
import { formatDateTime } from '@/lib/format';
import { formatPln } from '@/lib/money';
import { useAuctionDetail } from '@/lib/use-auction';
import { useNow } from '@/lib/use-now';

type PageNotice = 'published' | 'cancelled' | 'conflict' | null;

const LINK_BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-[var(--radius-field)] border border-border bg-surface px-4 font-medium hover:bg-primary-soft';

function priceLabel(auction: AuctionDetail, live: boolean): string {
  if (auction.bidCount === 0) {
    return 'Starting price';
  }
  return live ? 'Current price' : 'Final price';
}

function NoticeText({ notice, auction }: { notice: PageNotice; auction: AuctionDetail }) {
  if (notice === 'published') {
    return (
      <Notice tone="success">
        Your auction is live.{auction.endsAt === null ? '' : ` It ends ${formatDateTime(auction.endsAt)}.`}
      </Notice>
    );
  }
  if (notice === 'cancelled') {
    return <Notice tone="success">Auction cancelled.</Notice>;
  }
  if (notice === 'conflict') {
    return <Notice tone="error">This draft was already published or cancelled.</Notice>;
  }
  return null;
}

type OwnerProps = {
  auction: AuctionDetail;
  nowMs: number;
  onDone: (auction: AuctionDetail, notice: PageNotice) => void;
  onConflict: (failure: ApiFailure) => void;
};

function OwnerBlock({ auction, nowMs, onDone, onConflict }: OwnerProps) {
  const editHref = `/breeder/auctions/${encodeURIComponent(auction.id)}/edit`;

  if (auction.status === 'DRAFT') {
    return (
      <div className="flex flex-col gap-3">
        <p className="font-medium">Draft. Only you can see it.</p>
        <p className="text-sm text-muted">Runs {auction.durationHours} hours from publishing.</p>
        <div className="flex flex-wrap gap-2">
          <Link href={editHref} className={LINK_BUTTON}>
            Edit draft
          </Link>
          <PublishAction auction={auction} onDone={(next) => onDone(next, 'published')} onConflict={onConflict} />
          <CancelAction auction={auction} onDone={(next) => onDone(next, 'cancelled')} onConflict={onConflict} />
        </div>
      </div>
    );
  }
  if (auction.status === 'BLOCKED') {
    return <Notice tone="error">This auction was blocked by a moderator.</Notice>;
  }
  if (auction.status === 'CANCELLED') {
    return <p className="text-sm text-muted">You cancelled this auction.</p>;
  }
  const lock = editLock(auction, nowMs);
  if (lock === 'HAS_BIDS') {
    return <p className="text-sm text-muted">Locked: the auction has bids.</p>;
  }
  if (lock !== null) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={editHref} className={LINK_BUTTON}>
        Edit
      </Link>
      <CancelAction auction={auction} onDone={(next) => onDone(next, 'cancelled')} onConflict={onConflict} />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="flex flex-col gap-3">
        <div className="aspect-[4/3] rounded-[var(--radius-card)] bg-primary-soft motion-safe:animate-pulse" />
        <div className="h-7 w-2/3 rounded bg-primary-soft motion-safe:animate-pulse" />
        <div className="h-4 w-1/2 rounded bg-primary-soft motion-safe:animate-pulse" />
      </div>
      <div className="h-48 rounded-[var(--radius-card)] bg-primary-soft motion-safe:animate-pulse" />
    </div>
  );
}

function AuctionPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { me } = useAuth();
  const { detail, failure, offset, reload, replace } = useAuctionDetail(id);
  const now = useNow() + offset;
  const [notice, setNotice] = useState<PageNotice>(null);
  const refetchedForPhoto = useRef(false);
  const done = doneKey(searchParams.get('done'));

  useEffect(() => {
    if (done === null) {
      return;
    }
    setNotice(done === 'published' || done === 'cancelled' ? done : null);
    router.replace(`/auctions/${encodeURIComponent(id)}`);
  }, [done, id, router]);

  if (failure !== null && detail === null) {
    if (failure.status === 404) {
      return <AuctionUnavailable />;
    }
    return (
      <section className="flex max-w-md flex-col items-start gap-3">
        <p>Couldn&apos;t load this auction.</p>
        <FailureNotice failure={failure} />
        <Button type="button" variant="secondary" onClick={reload}>
          Try again
        </Button>
      </section>
    );
  }
  if (detail === null) {
    return <DetailSkeleton />;
  }

  const status = displayStatus(detail, now);
  const live = status.label === 'Live';
  const timeLeft = live && detail.endsAt !== null ? formatTimeLeft(detail.endsAt, now) : null;

  const onBroken = () => {
    if (refetchedForPhoto.current) {
      return false;
    }
    refetchedForPhoto.current = true;
    reload();
    return true;
  };

  const onConflict = (conflict: ApiFailure) => {
    setNotice(conflict.code === 'AUCTION_NOT_DRAFT' ? 'conflict' : null);
    reload();
  };

  const owner = detail.isOwner === true;

  return (
    <div className="flex flex-col gap-4">
      <NoticeText notice={notice} auction={detail} />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr] lg:items-start">
        <div className="flex flex-col gap-4">
          <Gallery title={detail.title} photos={detail.photos} onBroken={onBroken} />
          <h1 className="break-words text-2xl font-semibold">{detail.title}</h1>
        </div>
        <aside
          aria-label="Price and status"
          className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 lg:sticky lg:top-4 lg:row-span-2"
        >
          <div>
            <AuctionStatusBadge auction={detail} nowMs={now} />
          </div>
          <div>
            <p className="text-sm text-muted">{priceLabel(detail, live)}</p>
            <p className="text-[32px] font-semibold leading-tight tabular-nums">{formatPln(detail.currentPrice)}</p>
          </div>
          {detail.endsAt === null ? null : (
            <div className="text-sm">
              {timeLeft === null ? null : <p className="font-medium tabular-nums">{timeLeft}</p>}
              <p className="text-muted">
                {live ? 'Ends' : 'Ended'} <time dateTime={detail.endsAt}>{formatDateTime(detail.endsAt)}</time>
              </p>
            </div>
          )}
          <p className="text-sm text-muted tabular-nums">{bidCountText(detail.bidCount, live ? 'No bids yet' : 'No bids')}</p>
          {owner ? (
            <div className="border-t border-border pt-3">
              <OwnerBlock
                auction={detail}
                nowMs={now}
                onDone={(next, nextNotice) => {
                  setNotice(nextNotice);
                  replace(next);
                }}
                onConflict={onConflict}
              />
            </div>
          ) : null}
          {me?.role === 'ADMIN' ? (
            <Link
              href={`/admin/auctions/${encodeURIComponent(detail.id)}`}
              className="flex min-h-11 items-center text-primary underline underline-offset-4 hover:text-primary-hover"
            >
              View history
            </Link>
          ) : null}
        </aside>
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">Ring</dt>
            <dd className="break-all font-mono">{detail.ringNumber}</dd>
            <dt className="text-muted">Breed</dt>
            <dd>{BREED_LABELS[detail.breed]}</dd>
            <dt className="text-muted">Sex</dt>
            <dd>{SEX_LABELS[detail.sex]}</dd>
            <dt className="text-muted">Hatch year</dt>
            <dd>{detail.hatchYear}</dd>
            <dt className="text-muted">Seller</dt>
            <dd className="break-words">{detail.seller.displayName}</dd>
          </dl>
          {detail.description === '' ? null : (
            <section className="flex flex-col gap-1">
              <h2 className="font-semibold">Description</h2>
              <p className="whitespace-pre-wrap break-words">{detail.description}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AuctionRoute() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <AuctionPage />
    </Suspense>
  );
}
