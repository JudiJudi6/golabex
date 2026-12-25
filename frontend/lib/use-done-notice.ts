'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type DoneKey, doneKey } from './done-notice';

export type DoneNotice<Extra extends string = never> = DoneKey | Extra | null;

export function useDoneNotice<Extra extends string = never>(path: string) {
  const router = useRouter();
  const done = doneKey(useSearchParams().get('done'));
  const [notice, setNotice] = useState<DoneNotice<Extra>>(null);

  useEffect(() => {
    if (done !== null) {
      setNotice(done);
      router.replace(path);
    }
  }, [done, path, router]);

  return [notice, setNotice] as const;
}
