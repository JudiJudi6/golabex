'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ResendVerification } from '@/components/resend-verification';
import { AuthCard, Button, FailureNotice, Notice, TextField } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { afterLoginPath } from '@/lib/auth-routing';
import { safeNextPath } from '@/lib/next-path';
import { landingPath } from '@/lib/payments';
import { useSubmit } from '@/lib/use-submit';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const expired = searchParams.get('expired') === '1';
  const { reload } = useAuth();
  const { pending, failure, values, errors, submit } = useSubmit(
    ({ email, password }) => api.post<{ mfaRequired: boolean }>('/auth/login', { email, password }),
    (result) => {
      if (result.mfaRequired) {
        router.replace(afterLoginPath(result, next));
        return;
      }
      void reload()
        .then((me) => landingPath(next, me))
        .then((target) => router.replace(target));
    },
  );

  return (
    <AuthCard title="Log in">
      {expired ? <Notice tone="info">Session timed out, sign in again.</Notice> : null}
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={errors['email']}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={errors['password']}
        />
        <FailureNotice failure={failure} />
        <Button type="submit" disabled={pending}>
          {pending ? 'Signing in…' : 'Log in'}
        </Button>
      </form>
      {failure?.code === 'INVALID_CREDENTIALS' ? (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-primary hover:text-primary-hover">
            Just registered? Confirm your email first
          </summary>
          <ResendVerification initialEmail={values['email']} />
        </details>
      ) : null}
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
