'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { adminMfaRedirect } from '@/lib/auth-routing';

export function AdminMfaGate() {
  const { me } = useAuth();
  const target = adminMfaRedirect(me, usePathname());
  const router = useRouter();

  useEffect(() => {
    if (target !== null) {
      router.replace(target);
    }
  }, [target, router]);

  return null;
}
