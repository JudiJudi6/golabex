'use client';

import { useState } from 'react';
import { AuthCard, Button, FailureNotice, Notice, TextField } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    () => api.post('/auth/forgot-password', { email }),
    () => setSent(true),
  );

  if (sent) {
    return (
      <AuthCard title="Check your inbox">
        <Notice tone="info">If an account uses {email}, we sent a reset link. It is valid for 30 minutes.</Notice>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Reset your password">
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
        <FailureNotice failure={failure} />
        <Button type="submit" disabled={pending}>
          Send reset link
        </Button>
      </form>
    </AuthCard>
  );
}
