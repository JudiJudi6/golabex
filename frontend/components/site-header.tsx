'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';

export function SiteHeader() {
  const { status, me, logout } = useAuth();
  const router = useRouter();

  async function signOut() {
    await logout();
    router.push('/');
  }

  return (
    <header className="border-b border-border bg-surface">
      <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="mr-auto text-xl font-semibold text-primary">
          GołąbEx
        </Link>
        <Link href="/" className="text-text hover:text-primary">
          Browse
        </Link>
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
            <span className="text-muted">{me.displayName}</span>
            <button type="button" onClick={() => void signOut()} className="min-h-11 text-text hover:text-primary">
              Log out
            </button>
          </>
        ) : null}
      </nav>
    </header>
  );
}
