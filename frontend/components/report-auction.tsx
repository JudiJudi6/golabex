'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, FailureNotice, RadioGroup, TextArea } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { SHORT_WAIT_SECONDS } from '@/lib/format';
import { loginPathFor } from '@/lib/next-path';
import { REPORT_DETAILS_LENGTH, REPORT_MESSAGES, REPORT_REASON_LABELS, REPORT_REASONS, reportBody } from '@/lib/reports';
import { useSubmit } from '@/lib/use-submit';

const LINK = 'min-h-11 text-sm text-muted underline underline-offset-4 hover:text-primary';
const REASON_OPTIONS = REPORT_REASONS.map((reason) => ({ value: reason, label: REPORT_REASON_LABELS[reason] }));
const DAILY_LIMIT = { TOO_MANY_REQUESTS: 'You can send 10 reports a day. Try again later.' };

function ReportForm({ auctionId, onClose, onSent }: { auctionId: string; onClose: () => void; onSent: () => void }) {
  const { pending, failure, errors, submit } = useSubmit(
    (values) => api.post(`/auctions/${encodeURIComponent(auctionId)}/reports`, reportBody(values)),
    onSent,
    REPORT_MESSAGES,
  );
  const dailyLimit = (failure?.retryAfterSeconds ?? 0) > SHORT_WAIT_SECONDS;
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <p>A moderator will check it. The seller won&apos;t see who reported it.</p>
      <RadioGroup legend="Reason" name="reason" options={REASON_OPTIONS} error={errors['reason']} />
      <TextArea
        label="Details"
        name="details"
        hint={`${REPORT_DETAILS_LENGTH.min}-${REPORT_DETAILS_LENGTH.max} characters. Required for "${REPORT_REASON_LABELS.OTHER}".`}
        maxLength={REPORT_DETAILS_LENGTH.max}
        error={errors['details']}
      />
      <FailureNotice failure={failure} messages={dailyLimit ? DAILY_LIMIT : undefined} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Sending…' : 'Send report'}
        </Button>
      </div>
    </form>
  );
}

export function ReportAuction({ auctionId, isOwner }: { auctionId: string; isOwner: boolean }) {
  const { status, me } = useAuth();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const thanks = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (sent) {
      thanks.current?.focus();
    }
  }, [sent]);

  if (status === 'guest') {
    return (
      <Link href={loginPathFor(`/auctions/${encodeURIComponent(auctionId)}`)} className={`${LINK} flex items-center self-start`}>
        Log in to report this auction
      </Link>
    );
  }
  if (status !== 'user' || me === null || me.role === 'ADMIN' || isOwner) {
    return null;
  }
  return (
    <>
      {sent ? (
        <p ref={thanks} tabIndex={-1} role="status" className="text-sm text-muted">
          Thanks. A moderator will check this auction.
        </p>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={`${LINK} self-start`}>
          Report this auction
        </button>
      )}
      <Dialog open={open} title="Report this auction" onClose={() => setOpen(false)}>
        <ReportForm
          auctionId={auctionId}
          onClose={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            setSent(true);
          }}
        />
      </Dialog>
    </>
  );
}
