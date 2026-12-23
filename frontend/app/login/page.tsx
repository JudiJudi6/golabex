'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { ResendVerification } from '@/components/resend-verification';
import { AuthCard, Button, FailureNotice, TextField } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { safeNextPath } from '@/lib/next-path';
import { useSubmit } from '@/lib/use-submit';

function LoginForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get('next'));
  const { reload } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { pending, failure, errors, submit } = useSubmit(
    () => api.post<{ mfaRequired: boolean }>('/auth/login', { email, password }),
    () => {
      void reload().then(() => router.replace(next));
    },
  );

  return (
    <AuthCard title="Log in">
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors['email']}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors['password']}
        />
        <FailureNotice failure={failure} />
        <Button type="submit" disabled={pending}>
          {pending ? 'Signing in…' : 'Log in'}
        </Button>
      </form>
      {failure?.code === 'EMAIL_NOT_VERIFIED' ? <ResendVerification initialEmail={email} /> : null}
      <p className="text-sm text-muted">
        <Link href="/forgot-password" className="text-primary hover:text-primary-hover">
          Forgot your password?
        </Link>{' '}
        ·{' '}
        <Link href="/register" className="text-primary hover:text-primary-hover">
          Create an account
        </Link>
      </p>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
