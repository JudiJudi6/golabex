'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { MFA_SETUP_PATH } from '@/lib/auth-routing';
import { WON_PATH } from '@/lib/payments';

type NavLink = { href: string; label: string; active: (pathname: string) => boolean };

const BUYING_PATHS = ['/account/bids', WON_PATH];
const BROWSE: NavLink = { href: '/', label: 'Browse', active: (pathname) => pathname === '/' };
const ACCOUNT: NavLink = { href: '/account', label: 'Account', active: (pathname) => pathname.startsWith('/account') && !BUYING_PATHS.includes(pathname) };
const MY_BIDS: NavLink = { href: '/account/bids', label: 'My bids', active: (pathname) => pathname === '/account/bids' };
const WON: NavLink = { href: WON_PATH, label: 'Won', active: (pathname) => pathname === WON_PATH };
const ADMIN_LINKS: NavLink[] = [
  { href: '/admin/reports', label: 'Reports', active: (pathname) => pathname.startsWith('/admin/reports') },
  { href: '/admin/applications', label: 'Applications', active: (pathname) => pathname.startsWith('/admin/applications') },
  { href: '/admin/users', label: 'Users', active: (pathname) => pathname.startsWith('/admin/users') },
  { href: '/admin/auctions', label: 'Auctions', active: (pathname) => pathname.startsWith('/admin/auctions') },
  { href: '/admin/events', label: 'Events', active: (pathname) => pathname.startsWith('/admin/events') },
  ACCOUNT,
];
const BREEDER_LINKS: NavLink[] = [
  BROWSE,
  MY_BIDS,
  WON,
  { href: '/breeder/auctions', label: 'My auctions', active: (pathname) => pathname.startsWith('/breeder/auctions') },
  ACCOUNT,
];
const GUEST_LINKS: NavLink[] = [
  BROWSE,
  { href: '/login', label: 'Log in', active: (pathname) => pathname === '/login' },
  { href: '/register', label: 'Register', active: (pathname) => pathname === '/register' },
];
const MEMBER_LINKS: NavLink[] = [BROWSE, MY_BIDS, WON, ACCOUNT];
const MFA_PENDING_LINKS: NavLink[] = [{ href: MFA_SETUP_PATH, label: 'Set up MFA', active: () => true }];

export function SiteHeader() {
  const { status, me, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [signOutFailed, setSignOutFailed] = useState(false);

  async function signOut() {
    setSignOutFailed(false);
    try {
      await logout();
    } catch {
      setSignOutFailed(true);
      return;
    }
    router.push('/');
  }

  const links =
    status !== 'user' || me === null
      ? status === 'guest'
        ? GUEST_LINKS
        : [BROWSE]
      : me.role === 'BREEDER'
        ? BREEDER_LINKS
        : me.role === 'BUYER'
          ? MEMBER_LINKS
          : me.mfaEnabled
          ? ADMIN_LINKS
          : MFA_PENDING_LINKS;

  return (
    <header className="border-b border-border bg-surface">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 whitespace-nowrap px-4 py-3 text-sm sm:gap-x-4 sm:text-base"
      >
        <Link href="/" className="mr-auto flex min-h-11 items-center text-xl font-semibold text-primary">
          GołąbEx
        </Link>
        <div className="flex max-w-full items-center gap-3 overflow-x-auto sm:gap-4">
          {links.map((link) => {
            const current = link.active(pathname);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-11 items-center hover:text-primary ${current ? 'text-primary underline underline-offset-4' : 'text-text'}`}
              >
                {link.label}
              </Link>
            );
          })}
          {status === 'user' && me !== null ? (
            <>
              <span className="hidden max-w-40 truncate text-muted sm:block">{me.displayName}</span>
              <button type="button" onClick={() => void signOut()} className="min-h-11 text-text hover:text-primary">
                Log out
              </button>
            </>
          ) : null}
        </div>
      </nav>
      {signOutFailed && status === 'user' ? (
        <p role="alert" className="mx-auto max-w-6xl px-4 pb-3 text-sm text-danger">
          We couldn&apos;t log you out. You&apos;re still signed in. Try again.
        </p>
      ) : null}
    </header>
  );
}
