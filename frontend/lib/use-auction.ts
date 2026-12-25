'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from './api-client';
import { clockOffset } from './auction-time';
import type { AuctionDetail, Photo } from './auctions';
import { newestAuction } from './bidding';

type AuctionState = { detail: AuctionDetail | null; failure: ApiFailure | null; offset: number };

export function useAuctionDetail(id: string) {
  const [state, setState] = useState<AuctionState>({ detail: null, failure: null, offset: 0 });
  const currentId = useRef(id);
  const photosRefreshed = useRef(false);

  const replace = useCallback((detail: AuctionDetail) => {
    setState((previous) => ({
      detail: newestAuction(previous.detail, detail),
      failure: null,
      offset: clockOffset(detail.serverNow, Date.now()),
    }));
  }, []);

  const update = useCallback((serverNow: string, change: (detail: AuctionDetail) => AuctionDetail) => {
    setState((previous) =>
      previous.detail === null
        ? previous
        : { ...previous, detail: change(previous.detail), offset: clockOffset(serverNow, Date.now()) },
    );
  }, []);

  const reload = useCallback(async (): Promise<AuctionDetail | null> => {
    try {
      const detail = await api.getWithOptionalSession<AuctionDetail>(`/auctions/${encodeURIComponent(id)}`);
      if (currentId.current === id) {
        replace(detail);
      }
      return detail;
    } catch (error) {
      if (currentId.current === id) {
        const failure = error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null);
        setState((previous) =>
          previous.detail !== null && failure.status !== 404 ? previous : { ...previous, detail: null, failure },
        );
      }
      return null;
    }
  }, [id, replace]);

  useEffect(() => {
    currentId.current = id;
    void reload();
  }, [id, reload]);

  const refreshPhotosOnce = useCallback(() => {
    if (!photosRefreshed.current) {
      photosRefreshed.current = true;
      void reload();
    }
  }, [reload]);

  const setPhotos = useCallback((photos: Photo[]) => {
    setState((previous) => (previous.detail === null ? previous : { ...previous, detail: { ...previous.detail, photos } }));
  }, []);

  return { ...state, reload, replace, update, refreshPhotosOnce, setPhotos };
}
