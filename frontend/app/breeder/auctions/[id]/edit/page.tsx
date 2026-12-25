'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';
import { CancelAction, PublishAction } from '@/components/auction-actions';
import { AuctionStatusBadge } from '@/components/auction-photo';
import { PhotoManager } from '@/components/photo-manager';
import { Button, FailureNotice, Notice, TextArea, TextField } from '@/components/ui';
import { AuctionFailure, AuctionUnavailable } from '@/components/unavailable';
import { api, ApiFailure } from '@/lib/api-client';
import { DESCRIPTION_MAX_LENGTH, draftFieldMessages, TITLE_LENGTH } from '@/lib/auction-form';
import { type AuctionDetail, BREED_LABELS, type EditLock, editLock, lockReason, SEX_LABELS } from '@/lib/auctions';
import { withDone } from '@/lib/done-notice';
import { formatPln } from '@/lib/money';
import { useAuctionDetail } from '@/lib/use-auction';
import { useDoneNotice } from '@/lib/use-done-notice';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';

const LINK = 'flex min-h-11 items-center self-start text-primary underline underline-offset-4 hover:text-primary-hover';
const CONFLICT_LOCKS: Readonly<Partial<Record<string, EditLock>>> = { AUCTION_HAS_BIDS: 'HAS_BIDS', AUCTION_ENDED: 'ENDED' };

function EditSkeleton() {
  return (
    <div aria-hidden="true" className="mx-auto flex max-w-[640px] flex-col gap-4">
      <div className="h-8 w-2/3 rounded bg-primary-soft motion-safe:animate-pulse" />
      <div className="h-64 rounded-[var(--radius-card)] bg-primary-soft motion-safe:animate-pulse" />
    </div>
  );
}

function LockedAuction({ auction, lock }: { auction: AuctionDetail; lock: EditLock }) {
  return (
    <section className="mx-auto flex max-w-md flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-6">
      <h1 className="text-2xl font-semibold">This auction can&apos;t be edited anymore</h1>
      <p>{lockReason(lock, auction.status)}</p>
      <Link href={`/auctions/${encodeURIComponent(auction.id)}`} className={LINK}>
        View auction
      </Link>
    </section>
  );
}

type DetailsFormProps = {
  auction: AuctionDetail;
  onSaved: (auction: AuctionDetail) => void;
  onConflict: (failure: ApiFailure) => void;
  onDirty: (dirty: boolean) => void;
};

function DetailsForm({ auction, onSaved, onConflict, onDirty }: DetailsFormProps) {
  const [saved, setSaved] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    async ({ title, description }) => {
      setSaved(false);
      onDirty(false);
      try {
        return await api.patch<AuctionDetail>(`/auctions/${encodeURIComponent(auction.id)}`, {
          title: title ?? '',
          description: description ?? '',
        });
      } catch (error) {
        onDirty(true);
        if (error instanceof ApiFailure && (error.status === 409 || error.status === 404)) {
          onConflict(error);
        }
        throw error;
      }
    },
    (next) => {
      setSaved(true);
      onSaved(next);
    },
    draftFieldMessages(new Date().getFullYear()),
  );

  return (
    <form
      onSubmit={(event) => void submit(event)}
      onChange={() => {
        setSaved(false);
        onDirty(true);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <TextField
        label="Title"
        name="title"
        defaultValue={auction.title}
        maxLength={TITLE_LENGTH.max}
        required
        hint={`${TITLE_LENGTH.min}-${TITLE_LENGTH.max} characters.`}
        error={errors['title']}
      />
      <TextArea
        label="Description"
        name="description"
        defaultValue={auction.description}
        maxLength={DESCRIPTION_MAX_LENGTH}
        hint="Plain text. Optional."
        error={errors['description']}
      />
      <FailureNotice failure={failure} />
      {saved ? <Notice tone="success">Changes saved.</Notice> : null}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? 'Saving…' : 'Save changes'}
      </Button>
    </form>
  );
}

function FixedData({ auction }: { auction: AuctionDetail }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1">
      <dt className="text-muted">Ring</dt>
      <dd className="break-all font-mono">{auction.ringNumber}</dd>
      <dt className="text-muted">Breed</dt>
      <dd>{BREED_LABELS[auction.breed]}</dd>
      <dt className="text-muted">Sex</dt>
      <dd>{SEX_LABELS[auction.sex]}</dd>
      <dt className="text-muted">Hatch year</dt>
      <dd>{auction.hatchYear}</dd>
      <dt className="text-muted">Starting price</dt>
      <dd className="tabular-nums">{formatPln(auction.startingPrice)}</dd>
      <dt className="text-muted">Duration</dt>
      <dd>{auction.durationHours} h</dd>
    </dl>
  );
}

function EditAuction() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { detail, failure, offset, reload, replace, refreshPhotosOnce, setPhotos } = useAuctionDetail(id);
  const now = useNow() + offset;
  const [notice, setNotice] = useDoneNotice<'conflict'>(`/breeder/auctions/${encodeURIComponent(id)}/edit`);
  const [conflictLock, setConflictLock] = useState<EditLock | null>(null);
  const [dirty, setDirty] = useState(false);

  if (failure !== null && detail === null) {
    return <AuctionFailure failure={failure} onRetry={() => void reload()} />;
  }
  if (detail === null) {
    return <EditSkeleton />;
  }
  if (detail.isOwner !== true) {
    return <AuctionUnavailable />;
  }
  const lock = editLock(detail, now) ?? conflictLock;
  if (lock !== null) {
    return <LockedAuction auction={detail} lock={lock} />;
  }

  const draft = detail.status === 'DRAFT';
  const onConflict = (conflict: ApiFailure) => {
    setConflictLock(CONFLICT_LOCKS[conflict.code] ?? null);
    setNotice(conflict.code === 'AUCTION_NOT_DRAFT' ? 'conflict' : null);
    void reload();
  };

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-8">
      <header className="flex flex-col gap-2">
        <Link href="/breeder/auctions" className={LINK}>
          ← My auctions
        </Link>
        <h1 className="break-words text-2xl font-semibold">
          {draft ? 'Draft' : 'Edit'}: {detail.title}
        </h1>
        <div>
          <AuctionStatusBadge auction={detail} nowMs={now} />
        </div>
      </header>
      {notice === 'created' ? <Notice tone="success">Draft saved. Add photos, then publish.</Notice> : null}
      {notice === 'conflict' ? <Notice tone="error">This draft was already published or cancelled.</Notice> : null}
      <section aria-labelledby="details-heading" className="flex flex-col gap-4">
        <h2 id="details-heading" className="text-xl font-semibold">
          1. Details
        </h2>
        <FixedData auction={detail} />
        <DetailsForm auction={detail} onSaved={replace} onConflict={onConflict} onDirty={setDirty} />
      </section>
      <section aria-labelledby="photos-heading" className="flex flex-col gap-4">
        <h2 id="photos-heading" className="text-xl font-semibold">
          2. Photos
        </h2>
        <PhotoManager auction={detail} onPhotos={setPhotos} onConflict={onConflict} onStale={() => void reload()} onBroken={refreshPhotosOnce} />
      </section>
      <section aria-labelledby="publish-heading" className="flex flex-col gap-4">
        <h2 id="publish-heading" className="text-xl font-semibold">
          3. {draft ? 'Publish' : 'Auction'}
        </h2>
        {draft ? <p>Runs {detail.durationHours} hours from publishing.</p> : null}
        {draft && dirty ? <p className="text-sm text-muted">Save your changes in Details before you publish.</p> : null}
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <PublishAction
              auction={detail}
              disabled={dirty}
              onDone={(next) => router.push(withDone(`/auctions/${encodeURIComponent(next.id)}`, 'published'))}
              onConflict={onConflict}
            />
          ) : null}
          <CancelAction auction={detail} onDone={() => router.push(withDone('/breeder/auctions', 'cancelled'))} onConflict={onConflict} />
        </div>
      </section>
    </div>
  );
}

export default function EditAuctionPage() {
  return (
    <Suspense fallback={<EditSkeleton />}>
      <EditAuction />
    </Suspense>
  );
}
