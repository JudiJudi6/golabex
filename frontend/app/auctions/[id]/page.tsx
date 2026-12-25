'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { type RefObject, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CancelAction, PublishAction } from '@/components/auction-actions';
import { bidCountText } from '@/components/auction-card';
import { AuctionModeration } from '@/components/auction-moderation';
import { AuctionStatusBadge } from '@/components/auction-photo';
import { BidHistory } from '@/components/bid-history';
import { BidPanel } from '@/components/bid-panel';
import { Gallery } from '@/components/gallery';
import { ReportAuction } from '@/components/report-auction';
import { Button, ButtonLink, Notice, StatusBadge } from '@/components/ui';
import { AuctionFailure } from '@/components/unavailable';
import { WinnerBlock } from '@/components/winner-block';
import type { ApiFailure } from '@/lib/api-client';
import { formatTimeLeft } from '@/lib/auction-time';
import { type AuctionDetail, BREED_LABELS, editLock, SEX_LABELS, type VisibleStatus } from '@/lib/auctions';
import { useAuth } from '@/lib/auth-context';
import { auctionPhase, type AuctionPhase, bidAccess, type PlacedBid, withBidEvent, withPlacedBid } from '@/lib/bidding';
import { formatClock, formatDateTime } from '@/lib/format';
import { formatPln } from '@/lib/money';
import { useAuctionDetail } from '@/lib/use-auction';
import { useBidHistory } from '@/lib/use-bid-history';
import { type DoneNotice, useDoneNotice } from '@/lib/use-done-notice';
import { type Connection, useLiveAuction } from '@/lib/use-live-auction';
import { useNow } from '@/lib/use-now';
import { useOnScreen } from '@/lib/use-on-screen';

const EXTENSION_NOTE_MS = 5000;

const SALE_TEXT: Partial<Record<VisibleStatus, string>> = {
  AWAITING_PAYMENT: "Sold. Waiting for the buyer's payment.",
  PAID: 'Sold. The buyer has paid.',
  UNPAID: "The buyer didn't pay in time. You can list this pigeon again.",
};

type PageNotice = DoneNotice<'conflict'>;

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
          <ButtonLink href={editHref} variant="secondary">
            Edit draft
          </ButtonLink>
          <PublishAction auction={auction} onDone={(next) => onDone(next, 'published')} onConflict={onConflict} />
          <CancelAction auction={auction} onDone={(next) => onDone(next, 'cancelled')} onConflict={onConflict} />
        </div>
      </div>
    );
  }
  if (auction.status === 'BLOCKED') {
    return (
      <Notice tone="error">
        <span className="whitespace-pre-wrap break-words">
          Blocked by a moderator{auction.blockedReason === null ? '.' : `: ${auction.blockedReason}`}
        </span>
      </Notice>
    );
  }
  if (auction.status === 'CANCELLED') {
    return <p className="text-sm text-muted">You cancelled this auction.</p>;
  }
  const sale = SALE_TEXT[auction.status];
  if (sale !== undefined) {
    return <p>{sale}</p>;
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
      <ButtonLink href={editHref} variant="secondary">
        Edit
      </ButtonLink>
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

type BidBarProps = { price: string; timeLeft: string | null; urgent: boolean; input: RefObject<HTMLInputElement | null> };

function BidBar({ price, timeLeft, urgent, input }: BidBarProps) {
  return (
    <div className="fixed inset-x-0 bottom-0 flex items-center justify-between gap-4 border-t border-border bg-surface px-4 py-3 lg:hidden">
      <div className="min-w-0">
        <p className="text-xl font-semibold tabular-nums">{price}</p>
        <p className={`truncate text-sm tabular-nums ${urgent ? 'font-medium text-danger' : 'text-muted'}`}>{timeLeft}</p>
      </div>
      <Button
        type="button"
        onClick={() => {
          input.current?.scrollIntoView({ block: 'center' });
          input.current?.focus({ preventScroll: true });
        }}
      >
        Bid
      </Button>
    </div>
  );
}

type LiveNoteProps = { phase: AuctionPhase; connection: Connection; extendedTo: string | null };

function LiveNote({ phase, connection, extendedTo }: LiveNoteProps) {
  if (phase === 'over') {
    return null;
  }
  return (
    <>
      {connection === 'lost' ? <p className="text-sm font-medium text-warning">Reconnecting… Price may be outdated.</p> : null}
      {connection === 'off' ? (
        <p className="text-sm font-medium text-warning">Live updates are off. Refresh the page to see new bids.</p>
      ) : null}
      {extendedTo === null ? null : <p className="text-sm font-medium">Extended to {formatClock(extendedTo)} after a late bid.</p>}
    </>
  );
}

function useAuctionRoom(id: string) {
  const auction = useAuctionDetail(id);
  const { detail, offset, reload, update } = auction;
  const history = useBidHistory(id);
  const { reload: reloadHistory, add: addBid } = history;
  const now = useNow() + offset;
  const phase = detail === null ? 'over' : auctionPhase(detail, now);
  const active = detail?.status === 'ACTIVE';
  const published = detail !== null && detail.status !== 'DRAFT';
  const [extendedTo, setExtendedTo] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const lastPhase = useRef(phase);

  const reloadAfterEnd = useCallback(async () => {
    const payment = (await reload())?.myPayment;
    if (payment?.status === 'PENDING') {
      setAnnouncement(`You won. Pay ${formatPln(payment.amount)} by ${formatDateTime(payment.dueAt)}.`);
    }
  }, [reload]);

  const connection = useLiveAuction(id, active, {
    onJoined: () => {
      void reload();
      void reloadHistory();
    },
    onBid: (event) => {
      addBid(event);
      const newer = detail !== null && event.bidCount > detail.bidCount;
      const extended = newer && detail.endsAt !== null && Date.parse(event.endsAt) > Date.parse(detail.endsAt);
      if (extended) {
        setExtendedTo(event.endsAt);
      }
      if (newer) {
        const who = event.bidderAlias === detail.myAlias ? 'you' : event.bidderAlias;
        const extension = extended ? ` Extended to ${formatClock(event.endsAt)}.` : '';
        setAnnouncement(`New bid ${formatPln(event.amount)} by ${who}.${extension}`);
      }
      update(event.serverNow, (current) => withBidEvent(current, event));
    },
    onChanged: () => void reloadAfterEnd(),
  });

  useEffect(() => {
    if (published) {
      void reloadHistory();
    }
  }, [published, reloadHistory]);

  useEffect(() => {
    if (extendedTo === null) {
      return;
    }
    const timer = setTimeout(() => setExtendedTo(null), EXTENSION_NOTE_MS);
    return () => clearTimeout(timer);
  }, [extendedTo]);

  useEffect(() => {
    const previous = lastPhase.current;
    lastPhase.current = phase;
    if (previous === 'live' && phase === 'ending' && extendedTo === null) {
      setAnnouncement('Less than 2 minutes left.');
    } else if (previous === 'ending' && phase === 'closing') {
      setAnnouncement('Auction is closing.');
    } else if (previous === 'closing' && phase === 'over' && active) {
      void reloadAfterEnd();
    }
  }, [phase, active, extendedTo, reloadAfterEnd]);

  return { ...auction, history, now, phase, connection, extendedTo, announcement, announce: setAnnouncement, published };
}

function AuctionPage({ id }: { id: string }) {
  const { status: session, me } = useAuth();
  const { detail, failure, reload, replace, update, refreshPhotosOnce, ...room } = useAuctionRoom(id);
  const { history, now, phase, connection, extendedTo, announcement, announce, published } = room;
  const [notice, setNotice] = useDoneNotice<'conflict'>(`/auctions/${encodeURIComponent(id)}`);
  const cancelled = useSearchParams().get('checkout') === 'cancelled';
  const amountInput = useRef<HTMLInputElement>(null);
  const [bidForm, setBidForm] = useState<HTMLElement | null>(null);
  const bidFormVisible = useOnScreen(bidForm);

  if (failure !== null && detail === null) {
    return <AuctionFailure failure={failure} onRetry={() => void reload()} />;
  }
  if (detail === null) {
    return <DetailSkeleton />;
  }

  const live = phase !== 'over';
  const timeLeft = live && detail.endsAt !== null ? formatTimeLeft(detail.endsAt, now) : null;
  const access = bidAccess(detail, phase, session, me?.role === 'ADMIN');
  const stale = live && connection === 'lost';

  const onConflict = (conflict: ApiFailure) => {
    setNotice(conflict.code === 'AUCTION_NOT_DRAFT' ? 'conflict' : null);
    void reload();
  };

  const onPlaced = (placed: PlacedBid) => {
    history.add({ ...placed.bid, bidderAlias: placed.myAlias });
    announce(`Your bid ${formatPln(placed.bid.amount)} was placed.`);
    update(placed.serverNow, (current) => withPlacedBid(current, placed));
  };

  const owner = detail.isOwner === true;

  return (
    <div className={`flex flex-col gap-4 ${access === 'open' ? 'pb-20 lg:pb-0' : ''}`}>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <NoticeText notice={notice} auction={detail} />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Gallery title={detail.title} photos={detail.photos} onBroken={refreshPhotosOnce} />
          <h1 className="break-words text-2xl font-semibold">{detail.title}</h1>
        </div>
        <aside
          aria-label="Price and bids"
          className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 lg:sticky lg:top-4 lg:row-span-2 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto"
        >
          <div className="flex flex-wrap items-center gap-2">
            {phase === 'closing' ? <StatusBadge tone="warning">Closing</StatusBadge> : <AuctionStatusBadge auction={detail} nowMs={now} />}
          </div>
          <div>
            <p className="text-sm text-muted">{priceLabel(detail, live)}</p>
            <p className={`text-[32px] font-semibold leading-tight tabular-nums ${stale ? 'text-muted' : ''}`}>
              {formatPln(detail.currentPrice)}
            </p>
          </div>
          {detail.endsAt === null || detail.status === 'BLOCKED' ? null : (
            <div className="text-sm">
              {timeLeft === null ? null : (
                <p className={`text-base font-medium tabular-nums ${phase === 'ending' ? 'text-danger' : ''}`}>{timeLeft}</p>
              )}
              <p className="text-muted">
                {live ? 'Ends' : 'Ended'} <time dateTime={detail.endsAt}>{formatDateTime(detail.endsAt)}</time>
              </p>
            </div>
          )}
          <LiveNote phase={phase} connection={connection} extendedTo={extendedTo} />
          <p className="text-sm text-muted tabular-nums">{bidCountText(detail.bidCount, live ? 'No bids yet' : 'No bids')}</p>
          {detail.myPayment === null ? null : (
            <WinnerBlock
              auctionId={detail.id}
              payment={detail.myPayment}
              nowMs={now}
              cancelled={cancelled}
              onStale={() => void reload()}
            />
          )}
          <BidPanel auction={detail} access={access} phase={phase} formRef={setBidForm} inputRef={amountInput} onPlaced={onPlaced} reload={reload} />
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
          {published ? (
            <BidHistory
              auctionId={detail.id}
              bids={history.bids}
              failed={history.failed}
              bidCount={detail.bidCount}
              myAlias={detail.myAlias}
              nowMs={now}
              flashAmount={history.newestLive}
              emptyText={access === 'open' ? 'No bids yet. Be the first.' : live ? 'No bids yet.' : 'No bids.'}
              onRetry={() => void history.reload()}
            />
          ) : null}
          {me?.role === 'ADMIN' ? (
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <AuctionModeration auction={detail} nowMs={now} onChanged={reload} />
              <Link
                href={`/admin/auctions/${encodeURIComponent(detail.id)}`}
                className="flex min-h-11 items-center self-start text-primary underline underline-offset-4 hover:text-primary-hover"
              >
                View history
              </Link>
            </div>
          ) : null}
        </aside>
        <div className="flex min-w-0 flex-col gap-4">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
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
          <ReportAuction auctionId={detail.id} isOwner={owner} />
        </div>
      </div>
      {access === 'open' && !bidFormVisible ? (
        <BidBar price={formatPln(detail.currentPrice)} timeLeft={timeLeft} urgent={phase === 'ending'} input={amountInput} />
      ) : null}
    </div>
  );
}

export default function AuctionRoute() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <AuctionPage key={id} id={id} />
    </Suspense>
  );
}
