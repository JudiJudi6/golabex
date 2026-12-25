'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type Ref, type RefObject, useState } from 'react';
import { Button, Dialog, Notice, TextField } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import type { AuctionDetail } from '@/lib/auctions';
import { bidFailurePlan, needsConfirmation, type PlacedBid } from '@/lib/bidding';
import { formatPln, parsePln, plnInput } from '@/lib/money';
import { loginPathFor } from '@/lib/next-path';

type BidFormProps = {
  auctionId: string;
  currentPrice: number;
  minNextBid: number;
  formRef: Ref<HTMLFormElement>;
  inputRef: RefObject<HTMLInputElement | null>;
  onPlaced: (placed: PlacedBid) => void;
  reload: () => Promise<AuctionDetail | null>;
};

type Step = 'idle' | 'placing' | 'checking';

const STEP_LABELS: Readonly<Record<Step, string>> = { idle: 'Place bid', placing: 'Placing bid…', checking: 'Checking your bid…' };

export function BidForm({ auctionId, currentPrice, minNextBid, formRef, inputRef, onPlaced, reload }: BidFormProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState(() => plnInput(minNextBid));
  const [step, setStep] = useState<Step>('idle');
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const amount = parsePln(text);
  const belowMinimum = amount !== null && amount < minNextBid;

  function change(next: string) {
    setText(next);
    setInvalid(false);
    setError(null);
  }

  async function place(bid: number) {
    setConfirming(null);
    setError(null);
    setStep('placing');
    try {
      onPlaced(await api.post<PlacedBid>(`/auctions/${encodeURIComponent(auctionId)}/bids`, { amount: bid }));
    } catch (cause) {
      const failure = cause instanceof ApiFailure ? cause : new ApiFailure(0, 'INTERNAL_ERROR', null);
      const plan = bidFailurePlan(failure);
      if (plan.next === 'login') {
        router.push(loginPathFor(pathname));
        return;
      }
      if (plan.next === 'verify') {
        setStep('checking');
      }
      const auction = plan.next === 'stay' ? null : await reload();
      if (plan.next !== 'verify' || auction?.isLeading !== true) {
        setError(plan.text);
      }
    } finally {
      setStep('idle');
    }
  }

  function submit(event: { preventDefault(): void }) {
    event.preventDefault();
    if (step !== 'idle') {
      return;
    }
    if (amount === null || belowMinimum) {
      setInvalid(amount === null);
      inputRef.current?.focus();
      return;
    }
    if (needsConfirmation(amount, minNextBid)) {
      setConfirming(amount);
      return;
    }
    void place(amount);
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3">
      <TextField
        ref={inputRef}
        label="Your bid (PLN)"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        maxLength={12}
        className="tabular-nums"
        value={text}
        readOnly={step !== 'idle'}
        onChange={(event) => change(event.target.value)}
        hint={belowMinimum ? undefined : `Minimum bid ${formatPln(minNextBid)}`}
        error={invalid ? 'Enter an amount like 105.00.' : belowMinimum ? `Minimum is now ${formatPln(minNextBid)}.` : undefined}
      />
      {belowMinimum ? (
        <Button type="button" variant="secondary" disabled={step !== 'idle'} onClick={() => change(plnInput(minNextBid))}>
          Use {formatPln(minNextBid)}
        </Button>
      ) : null}
      {error === null ? null : <Notice tone="error">{error}</Notice>}
      <Button type="submit" disabled={step !== 'idle'}>
        {STEP_LABELS[step]}
      </Button>
      <p className="text-sm text-muted">Bids are binding.</p>
      <Dialog open={confirming !== null} title={`Bid ${formatPln(confirming ?? 0)}?`} onClose={() => setConfirming(null)}>
        <p>Current price is {formatPln(currentPrice)}. Bids are binding.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => (confirming === null ? undefined : void place(confirming))}>
            Place bid
          </Button>
          <Button type="button" variant="secondary" onClick={() => setConfirming(null)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </form>
  );
}
