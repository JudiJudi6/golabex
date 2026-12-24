'use client';

import { type ReactNode, useEffect } from 'react';
import type { ApiFailure } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { Button, FailureNotice } from './ui';

export function ListFailure({ failure, onRetry }: { failure: ApiFailure; onRetry: () => void }) {
  const { reload } = useAuth();

  useEffect(() => {
    if (failure.code === 'FORBIDDEN' || failure.code === 'MFA_REQUIRED') {
      void reload();
    }
  }, [failure, reload]);

  return (
    <div className="flex flex-col items-start gap-3">
      <FailureNotice failure={failure} />
      <Button type="button" variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function EmptyRow({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <tbody>
      <tr className="border-t border-border">
        <td colSpan={columns} className="px-3 py-8 text-center text-muted">
          {children}
        </td>
      </tr>
    </tbody>
  );
}

export const TH = 'whitespace-nowrap px-3 py-2 text-left text-sm font-medium text-muted';
export const TD = 'px-3 py-3 align-top';
