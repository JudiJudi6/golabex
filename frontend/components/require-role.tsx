'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { Button } from '@/components/ui';
import { type Me, useAuth } from '@/lib/auth-context';
import { adminMfaRedirect } from '@/lib/auth-routing';
import { loginPathFor } from '@/lib/next-path';

type Props = { roles: readonly Me['role'][]; children: ReactNode };

export function RequireRole({ roles, children }: Props) {
  const { status, me, reload } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const wrongRole = me !== null && !roles.includes(me.role);
  const allowed = status === 'user' && me !== null && !wrongRole && adminMfaRedirect(me, pathname) === null;

  useEffect(() => {
    if (status === 'guest') {
      router.replace(loginPathFor(`${pathname}${window.location.search}`));
    } else if (status === 'user' && wrongRole) {
      router.replace('/');
    }
  }, [status, wrongRole, pathname, router]);

  if (status === 'unavailable') {
    return (
      <section role="alert" className="flex max-w-md flex-col items-start gap-3">
        <p>We couldn&apos;t check if you&apos;re signed in.</p>
        <Button type="button" variant="secondary" onClick={() => void reload()}>
          Try again
        </Button>
      </section>
    );
  }
  if (!allowed) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p className="sr-only">Loading…</p>
        <div className="h-8 w-48 rounded bg-primary-soft motion-safe:animate-pulse" />
        <div className="h-32 rounded-[var(--radius-card)] bg-primary-soft motion-safe:animate-pulse" />
      </div>
    );
  }
  return children;
}
