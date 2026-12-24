'use client';

import { useState } from 'react';
import { Button, FailureNotice, Notice, TextField } from '@/components/ui';
import { api } from '@/lib/api-client';
import { type Me, useAuth } from '@/lib/auth-context';
import { ROLE_LABELS } from '@/lib/models';
import { useSubmit } from '@/lib/use-submit';

function ProfileForm({ me }: { me: Me }) {
  const { reload } = useAuth();
  const [saved, setSaved] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    ({ displayName }) => {
      setSaved(false);
      return api.patch<Me>('/account/profile', { displayName: displayName ?? '' });
    },
    () => {
      setSaved(true);
      void reload();
    },
  );

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <TextField
        label="Display name"
        name="displayName"
        defaultValue={me.displayName}
        autoComplete="nickname"
        maxLength={40}
        hint="3-40 letters, digits, spaces, dots, dashes or underscores"
        required
        error={errors['displayName']}
      />
      <FailureNotice failure={failure} />
      {saved ? <Notice tone="success">Profile saved.</Notice> : null}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? 'Saving…' : 'Save'}
      </Button>
    </form>
  );
}

export default function ProfilePage() {
  const { me } = useAuth();
  if (me === null) {
    return null;
  }
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Profile</h2>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
        <dt className="text-muted">Email</dt>
        <dd className="break-all">{me.email}</dd>
        <dt className="text-muted">Role</dt>
        <dd>{ROLE_LABELS[me.role]}</dd>
      </dl>
      <ProfileForm me={me} />
    </section>
  );
}
