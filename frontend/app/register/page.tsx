'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ResendVerification } from '@/components/resend-verification';
import { AuthCard, Button, FailureNotice, Notice, TextField } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';

export default function RegisterPage() {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    () => api.post('/auth/register', { email, displayName, password }),
    () => setSubmitted(true),
  );

  if (submitted) {
    return (
      <AuthCard title="Check your inbox">
        <Notice tone="info">
          If the address can be registered, we sent a confirmation link to {email}. The link is valid for 24 hours.
        </Notice>
        <ResendVerification initialEmail={email} />
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Create an account">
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
          label="Display name"
          name="displayName"
          autoComplete="nickname"
          required
          hint="3-40 characters. Other bidders never see it; auctions show an alias."
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          error={errors['displayName']}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          hint="12-128 characters. A few unrelated words work well."
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors['password']}
        />
        <FailureNotice failure={failure} />
        <Button type="submit" disabled={pending}>
          {pending ? 'Creating…' : 'Create account'}
        </Button>
      </form>
      <p className="text-sm text-muted">
        Already have an account?{' '}
        <Link href="/login" className="text-primary hover:text-primary-hover">
          Log in
        </Link>
      </p>
    </AuthCard>
  );
}
