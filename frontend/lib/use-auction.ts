'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from './api-client';
import { clockOffset } from './auction-time';
import type { AuctionDetail, Photo } from './auctions';

type AuctionState = { detail: AuctionDetail | null; failure: ApiFailure | null; offset: number };

export function useAuctionDetail(id: string) {
  const [state, setState] = useState<AuctionState>({ detail: null, failure: null, offset: 0 });
  const [version, setVersion] = useState(0);
  const photosRefreshed = useRef(false);

  const replace = useCallback((detail: AuctionDetail) => {
    setState({ detail, failure: null, offset: clockOffset(detail.serverNow, Date.now()) });
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getWithOptionalSession<AuctionDetail>(`/auctions/${encodeURIComponent(id)}`)
      .then((detail) => {
        if (active) {
          replace(detail);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          const failure = error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null);
          setState((previous) =>
            previous.detail !== null && failure.status !== 404 ? previous : { ...previous, detail: null, failure },
          );
        }
      });
    return () => {
      active = false;
    };
  }, [id, version, replace]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  const refreshPhotosOnce = useCallback(() => {
    if (!photosRefreshed.current) {
      photosRefreshed.current = true;
      reload();
    }
  }, [reload]);

  const setPhotos = useCallback((photos: Photo[]) => {
    setState((previous) => (previous.detail === null ? previous : { ...previous, detail: { ...previous.detail, photos } }));
  }, []);

  return { ...state, reload, replace, refreshPhotosOnce, setPhotos };
}
