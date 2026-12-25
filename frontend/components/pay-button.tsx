'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Button, Notice } from '@/components/ui';
import { api } from '@/lib/api-client';
import { loginPathFor } from '@/lib/next-path';
import { checkoutAddress, checkoutFailurePlan, NOT_OPENED } from '@/lib/payments';

type PayButtonProps = { auctionId: string; label?: string; onStale: () => void; children: ReactNode };

export function PayButton({ auctionId, label, onStale, children }: PayButtonProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setOpening(false);
      }
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  async function pay() {
    setOpening(true);
    setProblem(null);
    try {
      const { url } = await api.post<{ url: string }>(`/auctions/${encodeURIComponent(auctionId)}/checkout`);
      const address = checkoutAddress(url);
      if (address !== null) {
        window.location.assign(address);
        return;
      }
      setProblem(NOT_OPENED);
    } catch (error) {
      const plan = checkoutFailurePlan(error);
      if (plan.next === 'login') {
        router.push(loginPathFor(pathname));
        return;
      }
      setProblem(plan.text);
      if (plan.next === 'reload') {
        onStale();
      }
    }
    setOpening(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" aria-label={opening ? undefined : label} disabled={opening} onClick={() => void pay()}>
        {opening ? 'Opening Stripe…' : children}
      </Button>
      {problem === null ? null : <Notice tone="error">{problem}</Notice>}
    </div>
  );
}

export function PayHint() {
  return <p className="text-sm text-muted">You pay on Stripe&apos;s page. This is a test project: don&apos;t enter a real card.</p>;
}
