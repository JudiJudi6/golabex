'use client';

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { useId } from 'react';
import type { ApiFailure } from '@/lib/api-client';
import type { ErrorCodeName } from '@/lib/error-messages';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' };

export function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  const look =
    variant === 'primary'
      ? 'bg-primary text-white hover:bg-primary-hover'
      : 'border border-border bg-surface text-text hover:bg-primary-soft';
  return (
    <button
      className={`min-h-11 rounded-[var(--radius-field)] px-4 font-medium disabled:opacity-60 ${look} ${className}`}
      {...props}
    />
  );
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string };

export function TextField({ label, error, hint, ...props }: TextFieldProps) {
  const id = useId();
  const describedBy = [hint === undefined ? null : `${id}-hint`, error === undefined ? null : `${id}-error`]
    .filter((value) => value !== null)
    .join(' ');
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        className="min-h-11 rounded-[var(--radius-field)] border border-border bg-surface px-3 aria-invalid:border-danger"
        {...props}
      />
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Notice({ tone, children }: { tone: 'info' | 'success' | 'error'; children: ReactNode }) {
  const look = { info: 'border-border text-text', success: 'border-success text-success', error: 'border-danger text-danger' }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-[var(--radius-field)] border bg-surface px-3 py-2 ${look}`}>
      {children}
    </div>
  );
}

type FailureNoticeProps = { failure: ApiFailure | null; messages?: Partial<Record<ErrorCodeName, string>> };

export function FailureNotice({ failure, messages = {} }: FailureNoticeProps) {
  if (failure === null || failure.code === 'VALIDATION_FAILED') {
    return null;
  }
  const message = messages[failure.code] ?? failure.message;
  const wait = failure.retryAfterSeconds === null ? '' : ` (about ${failure.retryAfterSeconds} s)`;
  const reference = failure.code === 'INTERNAL_ERROR' && failure.requestId !== null ? ` Reference: ${failure.requestId}` : '';
  return <Notice tone="error">{`${message}${wait}${reference}`}</Notice>;
}

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-md rounded-[var(--radius-card)] border border-border bg-surface p-6">
      <h1 className="mb-4 text-2xl font-semibold">{title}</h1>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}
