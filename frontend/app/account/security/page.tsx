'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Button, FailureNotice, Notice, TextField } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { useSubmit } from '@/lib/use-submit';

type SetupResponse = { otpauthUri: string; qrDataUrl: string; secret: string };

type Phase = { step: 'overview' } | { step: 'scan'; setup: SetupResponse } | { step: 'codes'; codes: string[] };

const WRONG_PASSWORD = { INVALID_CREDENTIALS: 'The password is not correct.' };
const WRONG_CURRENT_PASSWORD = { INVALID_CREDENTIALS: 'The current password is not correct.' };
const WRONG_PASSWORD_OR_CODE = { INVALID_CREDENTIALS: 'The password or code is not correct.' };
const CODES_FILE = 'golabex-recovery-codes.txt';

function useStepUpCall() {
  const { reload } = useAuth();
  return useCallback(
    <T,>(call: Promise<T>) =>
      call.catch((error: unknown) => {
        if (error instanceof ApiFailure && error.code === 'INVALID_CREDENTIALS') {
          void reload();
        }
        throw error;
      }),
    [reload],
  );
}

function PasswordField({ error }: { error?: string }) {
  return (
    <TextField
      label="Current password"
      name="currentPassword"
      type="password"
      autoComplete="current-password"
      required
      error={error}
    />
  );
}

function ChangePassword() {
  const stepUp = useStepUpCall();
  const [formKey, setFormKey] = useState(0);
  const [changed, setChanged] = useState(false);
  const { pending, failure, errors, submit } = useSubmit(
    ({ currentPassword, newPassword }) => {
      setChanged(false);
      return stepUp(
        api.post('/account/password', { currentPassword: currentPassword ?? '', newPassword: newPassword ?? '' }),
      );
    },
    () => {
      setChanged(true);
      setFormKey((key) => key + 1);
    },
  );
  return (
    <form key={formKey} onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <PasswordField error={errors['currentPassword']} />
      <TextField
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        hint="12-128 characters"
        required
        error={errors['newPassword']}
      />
      <FailureNotice failure={failure} messages={WRONG_CURRENT_PASSWORD} />
      {changed ? <Notice tone="success">Password changed. Other devices were signed out.</Notice> : null}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? 'Changing…' : 'Change password'}
      </Button>
    </form>
  );
}

function SetupStep({ onReady }: { onReady: (setup: SetupResponse) => void }) {
  const stepUp = useStepUpCall();
  const { pending, failure, errors, submit } = useSubmit(
    ({ currentPassword }) =>
      stepUp(api.post<SetupResponse>('/account/mfa/setup', { currentPassword: currentPassword ?? '' })),
    onReady,
  );
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <p>Two-factor authentication is off. Turn it on to ask for a code from an authenticator app at every sign-in.</p>
      <PasswordField error={errors['currentPassword']} />
      <FailureNotice failure={failure} messages={WRONG_PASSWORD} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? 'Checking…' : 'Set up'}
      </Button>
    </form>
  );
}

function ScanStep({ setup, onEnabled }: { setup: SetupResponse; onEnabled: (codes: string[]) => void }) {
  const stepUp = useStepUpCall();
  const { pending, failure, errors, submit } = useSubmit(
    ({ currentPassword, code }) =>
      stepUp(
        api.post<{ recoveryCodes: string[] }>('/account/mfa/enable', {
          currentPassword: currentPassword ?? '',
          code: code ?? '',
        }),
      ),
    (result) => onEnabled(result.recoveryCodes),
  );
  return (
    <div className="flex flex-col gap-4">
      <p>Scan the QR code with your authenticator app, then enter the 6-digit code it shows.</p>
      <img src={setup.qrDataUrl} alt="QR code for your authenticator app" width={200} height={200} />
      <p className="text-sm text-muted">
        Can&apos;t scan it? Enter this key: <span className="break-all font-mono text-text">{setup.secret}</span>
      </p>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        <PasswordField error={errors['currentPassword']} />
        <TextField
          label="Code from your authenticator app"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          error={errors['code']}
        />
        <FailureNotice failure={failure} messages={WRONG_PASSWORD_OR_CODE} />
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? 'Turning on…' : 'Turn on'}
        </Button>
      </form>
    </div>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const text = `${codes.join('\n')}\n`;

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = CODES_FILE;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Save your recovery codes</h2>
      <p>
        Each code signs you in once if you lose your phone. They are shown only now. Store them somewhere safe, away
        from your password.
      </p>
      <ul className="grid grid-cols-1 gap-2 font-mono text-lg sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code} className="rounded-[var(--radius-field)] border border-border bg-surface px-3 py-2">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => void copy()}>
          {copyState === 'copied' ? 'Copied' : 'Copy'}
        </Button>
        <Button type="button" variant="secondary" onClick={download}>
          Download .txt
        </Button>
      </div>
      {copyState === 'failed' ? (
        <Notice tone="error">The browser blocked copying. Download the file or write the codes down.</Notice>
      ) : null}
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} />I saved these
        codes
      </label>
      <Button type="button" disabled={!saved} onClick={onDone} className="self-start">
        Done
      </Button>
    </section>
  );
}

function MfaOn({ canDisable, onAttempt, onDisabled }: { canDisable: boolean; onAttempt: () => void; onDisabled: () => void }) {
  const stepUp = useStepUpCall();
  const { pending, failure, errors, submit } = useSubmit(
    ({ currentPassword, code }) => {
      onAttempt();
      return stepUp(api.post('/account/mfa/disable', { currentPassword: currentPassword ?? '', code: code ?? '' }));
    },
    onDisabled,
  );
  if (!canDisable) {
    return (
      <p>
        Two-factor authentication is on. Administrators cannot turn it off; if you lose your phone and recovery codes,
        ask the operator to reset it.
      </p>
    );
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <p>Two-factor authentication is on. To turn it off, confirm with your password and a code.</p>
      <PasswordField error={errors['currentPassword']} />
      <TextField
        label="Code from your app or a recovery code"
        name="code"
        autoComplete="one-time-code"
        spellCheck={false}
        required
        error={errors['code']}
      />
      <FailureNotice failure={failure} messages={WRONG_PASSWORD_OR_CODE} />
      <Button type="submit" variant="secondary" disabled={pending} className="self-start">
        {pending ? 'Turning off…' : 'Turn off'}
      </Button>
    </form>
  );
}

function SecurityContent() {
  const { me, reload } = useAuth();
  const required = useSearchParams().get('setup') === 'required';
  const [phase, setPhase] = useState<Phase>({ step: 'overview' });
  const [notice, setNotice] = useState<string | null>(null);

  if (me === null) {
    return null;
  }
  const mfaPending = me.role === 'ADMIN' && !me.mfaEnabled;

  if (phase.step === 'codes') {
    return (
      <RecoveryCodes
        codes={phase.codes}
        onDone={() => {
          setPhase({ step: 'overview' });
          setNotice('Two-factor authentication is on. Other devices were signed out.');
          void reload();
        }}
      />
    );
  }

  return (
    <section className="flex flex-col gap-4">
      {required && !me.mfaEnabled ? (
        <Notice tone="info">Administrators must enable two-factor authentication.</Notice>
      ) : null}
      {mfaPending ? null : (
        <>
          <h2 className="text-xl font-semibold">Password</h2>
          <ChangePassword />
        </>
      )}
      <h2 className={`text-xl font-semibold ${mfaPending ? '' : 'mt-4'}`}>Two-factor authentication</h2>
      {notice === null ? null : <Notice tone="success">{notice}</Notice>}
      {me.mfaEnabled ? (
        <MfaOn
          canDisable={me.role !== 'ADMIN'}
          onAttempt={() => setNotice(null)}
          onDisabled={() => {
            setNotice('Two-factor authentication is off. Other devices were signed out.');
            void reload();
          }}
        />
      ) : phase.step === 'scan' ? (
        <ScanStep setup={phase.setup} onEnabled={(codes) => setPhase({ step: 'codes', codes })} />
      ) : (
        <SetupStep onReady={(setup) => setPhase({ step: 'scan', setup })} />
      )}
    </section>
  );
}

export default function SecurityPage() {
  return (
    <Suspense>
      <SecurityContent />
    </Suspense>
  );
}
