'use client';

import { useCallback, useState } from 'react';
import { api } from './api-client';
import { type Bid, mergeBids } from './bidding';
import type { Page } from './list-query';

type HistoryState = { bids: Bid[] | null; failed: boolean; newestLive: number | null };

export function useBidHistory(auctionId: string) {
  const [state, setState] = useState<HistoryState>({ bids: null, failed: false, newestLive: null });

  const reload = useCallback(async () => {
    try {
      const page = await api.getWithOptionalSession<Page<Bid>>(`/auctions/${encodeURIComponent(auctionId)}/bids`);
      setState((previous) => ({ ...previous, bids: mergeBids(previous.bids ?? [], page.items), failed: false }));
    } catch {
      setState((previous) => ({ ...previous, failed: previous.bids === null }));
    }
  }, [auctionId]);

  const add = useCallback((bid: Bid) => {
    setState((previous) => ({ ...previous, bids: mergeBids(previous.bids ?? [], [bid]), newestLive: bid.amount }));
  }, []);

  return { ...state, reload, add };
}
