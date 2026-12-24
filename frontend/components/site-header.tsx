'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { MFA_SETUP_PATH, SECURITY_PATH } from '@/lib/auth-routing';

export function SiteHeader() {
  const { status, me, logout } = useAuth();
  const router = useRouter();

  async function signOut() {
    await logout();
    router.push('/');
  }

  const mfaPending = me?.role === 'ADMIN' && !me.mfaEnabled;

  return (
    <header className="border-b border-border bg-surface">
      <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center gap-4 whitespace-nowrap px-4 py-3">
        <Link href="/" className="mr-auto text-xl font-semibold text-primary">
          GołąbEx
        </Link>
        {mfaPending ? null : (
          <Link href="/" className="text-text hover:text-primary">
            Browse
          </Link>
        )}
        {status === 'guest' ? (
          <>
            <Link href="/login" className="text-text hover:text-primary">
              Log in
            </Link>
            <Link href="/register" className="text-text hover:text-primary">
              Register
            </Link>
          </>
        ) : null}
        {status === 'user' && me !== null ? (
          <>
            <Link href={mfaPending ? MFA_SETUP_PATH : SECURITY_PATH} className="text-text hover:text-primary">
              {mfaPending ? 'Set up MFA' : 'Security'}
            </Link>
            <span className="hidden max-w-40 truncate text-muted sm:block">{me.displayName}</span>
            <button type="button" onClick={() => void signOut()} className="min-h-11 text-text hover:text-primary">
              Log out
            </button>
          </>
        ) : null}
      </nav>
    </header>
  );
}
