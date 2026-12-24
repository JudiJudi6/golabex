'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { RequireRole } from '@/components/require-role';
import { useAuth } from '@/lib/auth-context';
import { SECURITY_PATH } from '@/lib/auth-routing';

const ALL_ROLES = ['BUYER', 'BREEDER', 'ADMIN'] as const;

const TABS = [
  { href: '/account', label: 'Profile', roles: ALL_ROLES },
  { href: SECURITY_PATH, label: 'Security', roles: ALL_ROLES },
  { href: '/account/breeder-application', label: 'Breeder application', roles: ['BUYER', 'BREEDER'] },
] as const;

function AccountTabs() {
  const { me } = useAuth();
  const pathname = usePathname();
  if (me === null || (me.role === 'ADMIN' && !me.mfaEnabled)) {
    return null;
  }
  return (
    <nav aria-label="Account" className="flex gap-1 overflow-x-auto whitespace-nowrap border-b border-border">
      {TABS.filter((tab) => (tab.roles as readonly string[]).includes(me.role)).map((tab) => {
        const current = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={current ? 'page' : undefined}
            className={`-mb-px flex min-h-11 items-center border-b-2 px-3 hover:text-primary ${
              current ? 'border-primary text-primary' : 'border-transparent text-text'
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole roles={ALL_ROLES}>
      <div className="mx-auto flex max-w-[640px] flex-col gap-6">
        <h1 className="text-2xl font-semibold">Account</h1>
        <AccountTabs />
        {children}
      </div>
    </RequireRole>
  );
}
