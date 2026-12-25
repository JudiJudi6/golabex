'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiFailure } from './api-client';
import type { Page } from './list-query';

type ListState<T> = { data: Page<T> | null; failure: ApiFailure | null; loading: boolean };

export function usePagedList<T>(path: string, read: <R>(path: string) => Promise<R> = api.get) {
  const [state, setState] = useState<ListState<T>>({ data: null, failure: null, loading: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setState((previous) => ({ ...previous, loading: true }));
    read<Page<T>>(path)
      .then((data) => {
        if (active) {
          setState({ data, failure: null, loading: false });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          const failure = error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null);
          setState({ data: null, failure, loading: false });
        }
      });
    return () => {
      active = false;
    };
  }, [path, read, version]);

  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  const replaceItem = useCallback((match: (item: T) => boolean, next: T) => {
    setState((previous) =>
      previous.data === null
        ? previous
        : { ...previous, data: { ...previous.data, items: previous.data.items.map((item) => (match(item) ? next : item)) } },
    );
  }, []);

  return { ...state, refresh, replaceItem };
}
