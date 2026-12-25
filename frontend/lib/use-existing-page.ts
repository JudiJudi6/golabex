'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { correctedPage, type Page } from './list-query';

export function useExistingPage<T>(data: Page<T> | null, page: number, pathFor: (page: number) => string) {
  const router = useRouter();
  const target = correctedPage(data, page);
  const path = target === null ? null : pathFor(target);

  useEffect(() => {
    if (path !== null) {
      router.replace(path);
    }
  }, [path, router]);
}
