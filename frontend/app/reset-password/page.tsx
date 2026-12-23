'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthCard, Button, FailureNotice, Notice, TextField } from '@/components/ui';
import { api } from '@/lib/api-client';
import { takeTokenFromHash } from '@/lib/url-token';
import { useSubmit } from '@/lib/use-submit';

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [newPassword, setNewPassword] = useState('');
  const [done, setDone] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    () => api.post('/auth/reset-password', { token, newPassword }),
    () => setDone(true),
  );

  useEffect(() => {
    setToken(takeTokenFromHash());
  }, []);

  if (done) {
    return (
      <AuthCard title="Password changed">
        <Notice tone="success">Your password was changed. Other devices were signed out.</Notice>
        <Link href="/login" className="text-primary hover:text-primary-hover">
          Log in
        </Link>
      </AuthCard>
    );
  }
  if (token === null || failure?.code === 'INVALID_TOKEN') {
    return (
      <AuthCard title="Link not valid">
        <Notice tone="error">This link is invalid, expired or already used.</Notice>
        <Link href="/forgot-password" className="text-primary hover:text-primary-hover">
          Request a new link
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          hint="12-128 characters. A few unrelated words work well."
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          error={errors['newPassword']}
        />
        <FailureNotice failure={failure} />
        <Button type="submit" disabled={pending || token === undefined}>
          Change password
        </Button>
      </form>
    </AuthCard>
  );
}
