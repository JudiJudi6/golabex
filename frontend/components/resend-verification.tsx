'use client';

import { useState } from 'react';
import { api } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Button, FailureNotice, Notice, TextField } from './ui';

export function ResendVerification({ initialEmail = '' }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    () => api.post('/auth/resend-verification', { email }),
    () => setSent(true),
  );

  if (sent) {
    return <Notice tone="success">If your account still needs confirmation, a new link is on its way.</Notice>;
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" noValidate>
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
      <FailureNotice failure={failure} />
      <Button type="submit" variant="secondary" disabled={pending}>
        Resend verification email
      </Button>
    </form>
  );
}
