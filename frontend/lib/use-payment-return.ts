'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from './api-client';
import type { AuctionDetail } from './auctions';
import { type MyPayment, type PaymentReading, type PaymentReturn, paymentReturn, POLL_INTERVAL_MS } from './payments';

async function readPayment(auctionId: string): Promise<PaymentReading> {
  try {
    return (await api.get<AuctionDetail>(`/auctions/${encodeURIComponent(auctionId)}`)).myPayment ?? 'not-mine';
  } catch (error) {
    return error instanceof ApiFailure && (error.status === 404 || error.status === 400) ? 'not-mine' : 'unreadable';
  }
}

export function usePaymentReturn(auctionId: string | null, onSettled: () => void) {
  const [state, setState] = useState<PaymentReturn | null>(null);
  const [round, setRound] = useState(0);
  const settled = useRef(onSettled);

  useEffect(() => {
    settled.current = onSettled;
  });

  useEffect(() => {
    setState(null);
    if (auctionId === null) {
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let known: MyPayment | null = null;
    const startedAt = Date.now();

    async function check(id: string) {
      const reading = await readPayment(id);
      if (!active) {
        return;
      }
      const next = paymentReturn(known, reading, Date.now() - startedAt);
      known = next.payment;
      setState(next);
      if (next.view === 'checking') {
        timer = setTimeout(() => void check(id), POLL_INTERVAL_MS);
      } else if (next.view === 'received' || next.view === 'closed') {
        settled.current();
      }
    }

    void check(auctionId);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [auctionId, round]);

  const checkAgain = useCallback(() => setRound((value) => value + 1), []);
  const waiting = auctionId !== null && (state === null || state.view === 'checking' || state.view === 'slow');

  return { state, waiting, checkAgain };
}
