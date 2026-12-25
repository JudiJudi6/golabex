'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, FailureNotice, Notice, TextArea } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import type { AuctionDetail } from '@/lib/auctions';
import { formatDateTime } from '@/lib/format';
import { blockEffects, moderationChoice } from '@/lib/moderation';
import { checkedReason, REASON_LENGTH, REASON_MESSAGES } from '@/lib/reason';
import { useSubmit } from '@/lib/use-submit';

type BlockFormProps = { auction: AuctionDetail; onChanged: () => Promise<unknown>; onClose: () => void; onBlocked: () => void };

function BlockForm({ auction, onChanged, onClose, onBlocked }: BlockFormProps) {
  const { pending, failure, errors, submit } = useSubmit(
    async ({ reason }) => {
      await api.post(`/admin/auctions/${encodeURIComponent(auction.id)}/block`, { reason: checkedReason(reason) });
      await onChanged();
    },
    onBlocked,
    REASON_MESSAGES,
  );
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <p>{blockEffects(auction.status)}</p>
      <TextArea
        label="Reason (sent to the seller)"
        name="reason"
        minLength={REASON_LENGTH.min}
        maxLength={REASON_LENGTH.max}
        required
        autoFocus
        error={errors['reason']}
      />
      <FailureNotice failure={failure} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? 'Blocking…' : 'Block auction'}
        </Button>
      </div>
    </form>
  );
}

type AuctionModerationProps = { auction: AuctionDetail; nowMs: number; onChanged: () => Promise<unknown> };

export function AuctionModeration({ auction, nowMs, onChanged }: AuctionModerationProps) {
  const [blocking, setBlocking] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const choice = moderationChoice(auction, nowMs);

  useEffect(() => {
    if (done !== null) {
      doneRef.current?.focus();
    }
  }, [done]);

  async function unblock() {
    setUnblocking(true);
    setFailure(null);
    setDone(null);
    try {
      await api.post(`/admin/auctions/${encodeURIComponent(auction.id)}/unblock`);
      await onChanged();
      setDone("Auction unblocked. It's live again.");
    } catch (error) {
      setFailure(error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null));
    } finally {
      setUnblocking(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <div ref={doneRef} tabIndex={-1}>
        {done === null ? null : <Notice tone="success">{done}</Notice>}
      </div>
      {auction.blockedReason === null ? null : (
        <p className="max-w-full whitespace-pre-wrap break-words">
          <span className="text-muted">Reason:</span> {auction.blockedReason}
        </p>
      )}
      {choice === 'ended' && auction.endsAt !== null ? (
        <p className="text-sm text-muted">It ended {formatDateTime(auction.endsAt)}, so it can&apos;t be unblocked.</p>
      ) : null}
      <FailureNotice failure={failure} />
      {choice === 'block' ? (
        <Button
          type="button"
          variant="secondary-danger"
          onClick={() => {
            setDone(null);
            setFailure(null);
            setBlocking(true);
          }}
        >
          Block auction
        </Button>
      ) : null}
      {choice === 'unblock' ? (
        <Button type="button" variant="secondary" disabled={unblocking} onClick={() => void unblock()}>
          {unblocking ? 'Unblocking…' : 'Unblock auction'}
        </Button>
      ) : null}
      <Dialog open={blocking} title="Block this auction?" onClose={() => setBlocking(false)}>
        <BlockForm
          auction={auction}
          onChanged={onChanged}
          onClose={() => setBlocking(false)}
          onBlocked={() => {
            setBlocking(false);
            setDone('Auction blocked.');
          }}
        />
      </Dialog>
    </div>
  );
}
