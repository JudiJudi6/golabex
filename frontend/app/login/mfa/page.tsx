'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AuthCard, Button, FailureNotice, TextField } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { safeNextPath } from '@/lib/next-path';
import { landingPath } from '@/lib/payments';
import { useSubmit } from '@/lib/use-submit';

function MfaForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get('next'));
  const { reload } = useAuth();
  const [recovery, setRecovery] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    ({ code }) => api.post('/auth/mfa/verify', { code: code ?? '' }),
    () => {
      void reload()
        .then((me) => landingPath(next, me))
        .then((target) => router.replace(target));
    },
  );

  useEffect(() => {
    if (failure?.code === 'UNAUTHENTICATED') {
      router.replace(`/login?expired=1&next=${encodeURIComponent(next)}`);
    }
  }, [failure, next, router]);

  return (
    <AuthCard title="Two-factor authentication">
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        {recovery ? (
          <TextField
            key="recovery"
            label="Recovery code"
            name="code"
            autoComplete="off"
            spellCheck={false}
            placeholder="xxxxx-xxxxx-xxxxx-xxxxx"
            required
            error={errors['code']}
          />
        ) : (
          <TextField
            key="totp"
            label="Code from your authenticator app"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            error={errors['code']}
          />
        )}
        <FailureNotice failure={failure} messages={{ INVALID_CREDENTIALS: 'The code is not correct.' }} />
        <Button type="submit" disabled={pending}>
          {pending ? 'Verifying…' : 'Verify'}
        </Button>
      </form>
      <button
        type="button"
        onClick={() => setRecovery(!recovery)}
        className="min-h-11 self-start text-sm text-primary hover:text-primary-hover"
      >
        {recovery ? 'Use the authenticator app' : 'Use a recovery code'}
      </button>
    </AuthCard>
  );
}

export default function LoginMfaPage() {
  return (
    <Suspense>
      <MfaForm />
    </Suspense>
  );
}
