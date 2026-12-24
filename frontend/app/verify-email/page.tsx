'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ResendVerification } from '@/components/resend-verification';
import { AuthCard, Notice } from '@/components/ui';
import { api } from '@/lib/api-client';
import { takeTokenFromHash } from '@/lib/url-token';

type State = 'verifying' | 'verified' | 'invalid';

export default function VerifyEmailPage() {
  const [state, setState] = useState<State>('verifying');

  useEffect(() => {
    const token = takeTokenFromHash();
    if (token === null) {
      setState('invalid');
      return;
    }
    api.post('/auth/verify-email', { token }).then(
      () => setState('verified'),
      () => setState('invalid'),
    );
  }, []);

  if (state === 'verifying') {
    return (
      <AuthCard title="Confirming your email">
        <Notice tone="info">Checking your link…</Notice>
      </AuthCard>
    );
  }
  if (state === 'verified') {
    return (
      <AuthCard title="Email confirmed">
        <Notice tone="success">Your account is active.</Notice>
        <Link href="/login" className="text-primary hover:text-primary-hover">
          Log in
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Link not valid">
      <Notice tone="error">This link is invalid, expired or already used. Request a new one below.</Notice>
      <ResendVerification />
    </AuthCard>
  );
}
