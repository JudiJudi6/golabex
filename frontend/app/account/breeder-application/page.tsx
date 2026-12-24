'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, FailureNotice, Notice, TextArea, TextField } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatDateTime } from '@/lib/format';
import type { Application } from '@/lib/models';
import { useSubmit } from '@/lib/use-submit';

const FIELD_MESSAGES = {
  farmName: 'Use 3-100 characters on one line.',
  registryNumber: 'Use 3-40 characters on one line.',
  region: 'Use 2-60 characters on one line.',
  motivation: 'Use 20-1000 characters.',
};

type Load = { phase: 'loading' } | { phase: 'failed'; failure: ApiFailure } | { phase: 'ready'; application: Application | null };

function ApplicationForm({ previous, onSubmitted }: { previous: Application | null; onSubmitted: (refetch: boolean, application?: Application) => void }) {
  const { pending, failure, errors, submit } = useSubmit(
    ({ farmName, registryNumber, region, motivation }) =>
      api.post<{ application: Application }>('/account/breeder-application', {
        farmName: farmName ?? '',
        registryNumber: registryNumber ?? '',
        region: region ?? '',
        motivation: motivation ?? '',
      }),
    (result) => onSubmitted(false, result.application),
    FIELD_MESSAGES,
  );

  useEffect(() => {
    if (failure?.code === 'APPLICATION_OPEN') {
      onSubmitted(true);
    }
  }, [failure, onSubmitted]);

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <TextField
        label="Farm name"
        name="farmName"
        defaultValue={previous?.farmName}
        minLength={3}
        maxLength={100}
        required
        autoFocus={previous !== null}
        error={errors['farmName']}
      />
      <TextField
        label="Registry number"
        name="registryNumber"
        defaultValue={previous?.registryNumber}
        minLength={3}
        maxLength={40}
        spellCheck={false}
        required
        error={errors['registryNumber']}
      />
      <TextField label="Region" name="region" defaultValue={previous?.region} minLength={2} maxLength={60} required error={errors['region']} />
      <TextArea
        label="Why do you want to sell?"
        name="motivation"
        defaultValue={previous?.motivation}
        minLength={20}
        maxLength={1000}
        hint="At least 20 characters"
        required
        error={errors['motivation']}
      />
      <FailureNotice failure={failure} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? 'Submitting…' : 'Submit application'}
      </Button>
    </form>
  );
}

function ApplicationDetails({ application }: { application: Application }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[max-content_1fr] sm:gap-y-2">
      <dt className="text-muted">Farm name</dt>
      <dd className="break-words">{application.farmName}</dd>
      <dt className="text-muted">Registry number</dt>
      <dd className="break-all font-mono">{application.registryNumber}</dd>
      <dt className="text-muted">Region</dt>
      <dd className="break-words">{application.region}</dd>
      <dt className="text-muted">Why you want to sell</dt>
      <dd className="whitespace-pre-wrap break-words">{application.motivation}</dd>
    </dl>
  );
}

function ApplicationState({ application, onApplyAgain }: { application: Application; onApplyAgain: () => void }) {
  if (application.status === 'PENDING') {
    return (
      <>
        <Notice tone="info">Submitted on {formatDateTime(application.createdAt)}. An administrator will review it.</Notice>
        <ApplicationDetails application={application} />
      </>
    );
  }
  if (application.status === 'APPROVED') {
    return <Notice tone="success">You&apos;re a breeder. You can list pigeons for auction once listings open.</Notice>;
  }
  return (
    <>
      <RejectionNotice reason={application.decisionReason} />
      <Button type="button" variant="secondary" onClick={onApplyAgain} className="self-start">
        Apply again
      </Button>
    </>
  );
}

function RejectionNotice({ reason }: { reason: string | null }) {
  return (
    <Notice tone="error">
      <span className="whitespace-pre-wrap break-words">Not approved: {reason}</span>
    </Notice>
  );
}

export default function BreederApplicationPage() {
  const { me } = useAuth();
  const [load, setLoad] = useState<Load>({ phase: 'loading' });
  const [applyingAgain, setApplyingAgain] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get<{ application: Application | null }>('/account/breeder-application')
      .then(({ application }) => active && setLoad({ phase: 'ready', application }))
      .catch((error: unknown) => {
        if (active) {
          setLoad({ phase: 'failed', failure: error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null) });
        }
      });
    return () => {
      active = false;
    };
  }, [version]);

  const onSubmitted = useCallback((refetch: boolean, application?: Application) => {
    setApplyingAgain(false);
    if (refetch || application === undefined) {
      setVersion((value) => value + 1);
      return;
    }
    setLoad({ phase: 'ready', application });
  }, []);

  if (me?.role === 'ADMIN') {
    return <p>Breeder applications are for buyer accounts.</p>;
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Breeder application</h2>
      {load.phase === 'loading' ? (
        <div aria-busy="true" className="flex flex-col gap-3">
          <p className="sr-only">Loading…</p>
          <div className="h-11 rounded bg-primary-soft motion-safe:animate-pulse" />
          <div className="h-28 rounded bg-primary-soft motion-safe:animate-pulse" />
        </div>
      ) : null}
      {load.phase === 'failed' ? (
        <>
          <FailureNotice failure={load.failure} />
          <Button type="button" variant="secondary" onClick={() => setVersion((value) => value + 1)} className="self-start">
            Try again
          </Button>
        </>
      ) : null}
      {load.phase === 'ready' && (load.application === null || applyingAgain) ? (
        <>
          {load.application?.status === 'REJECTED' ? (
            <RejectionNotice reason={load.application.decisionReason} />
          ) : (
            <p>Breeders can list pigeons for auction. An administrator reviews each application.</p>
          )}
          <ApplicationForm previous={load.application} onSubmitted={onSubmitted} />
        </>
      ) : null}
      {load.phase === 'ready' && load.application !== null && !applyingAgain ? (
        <ApplicationState application={load.application} onApplyAgain={() => setApplyingAgain(true)} />
      ) : null}
    </section>
  );
}
