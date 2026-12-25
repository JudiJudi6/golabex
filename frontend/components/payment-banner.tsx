'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ButtonLink } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatDateTime } from '@/lib/format';
import type { Page } from '@/lib/list-query';
import { formatPln } from '@/lib/money';
import { DUE_PAYMENTS, formatDueIn, paymentsToRemind, WON_PATH, type WonAuction } from '@/lib/payments';
import { useNow } from '@/lib/use-now';

const MINUTE_MS = 60_000;

export function PaymentBanner() {
  const { me } = useAuth();
  const pathname = usePathname();
  const now = useNow(MINUTE_MS);
  const [due, setDue] = useState<WonAuction[]>([]);

  useEffect(() => {
    if (me === null || me.role === 'ADMIN') {
      setDue([]);
      return;
    }
    let active = true;
    const show = (items: WonAuction[]) => {
      if (active) {
        setDue(items);
      }
    };
    api.get<Page<WonAuction>>(DUE_PAYMENTS).then(
      ({ items }) => show(items),
      () => show([]),
    );
    return () => {
      active = false;
    };
  }, [me, pathname]);

  const open = paymentsToRemind(due, pathname, now);
  const [first] = open;
  if (first === undefined) {
    return null;
  }
  const single = open.length === 1;

  return (
    <aside aria-label="Payment due" className="border-b border-warning bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        {single ? (
          <p className="min-w-0 break-words">
            You won <span className="font-medium">{first.title}</span>. Pay {formatPln(first.finalPrice)} by{' '}
            {formatDateTime(first.payment.dueAt)}{' '}
            <span className="whitespace-nowrap font-medium text-warning">({formatDueIn(first.payment.dueAt, now)})</span>.
          </p>
        ) : (
          <p>You have {open.length} auctions to pay for.</p>
        )}
        <div className="flex shrink-0 flex-col">
          <ButtonLink href={single ? `/auctions/${encodeURIComponent(first.auctionId)}` : WON_PATH}>Review and pay</ButtonLink>
        </div>
      </div>
    </aside>
  );
}
