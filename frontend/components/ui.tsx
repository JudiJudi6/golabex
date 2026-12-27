'use client';

import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, ReactNode, RefObject, TextareaHTMLAttributes } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ApiFailure } from '@/lib/api-client';
import type { ErrorCodeName } from '@/lib/error-messages';
import { formatWait } from '@/lib/format';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'secondary-danger' | 'danger' };

const BUTTON_LOOKS = {
  primary: 'bg-primary text-white hover:bg-primary-hover',
  secondary: 'border border-border bg-surface text-text hover:bg-primary-soft',
  'secondary-danger': 'border border-border bg-surface text-danger hover:border-danger',
  danger: 'bg-danger text-white hover:opacity-90',
} as const;

export function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  const look = BUTTON_LOOKS[variant];
  return (
    <button
      className={`min-h-11 rounded-[var(--radius-field)] px-4 font-medium disabled:opacity-60 ${look} ${className}`}
      {...props}
    />
  );
}

type ButtonLinkProps = Omit<ComponentProps<typeof Link>, 'className'> & { variant?: 'primary' | 'secondary' };

export function ButtonLink({ variant = 'primary', ...props }: ButtonLinkProps) {
  return (
    <Link
      className={`inline-flex min-h-11 items-center justify-center rounded-[var(--radius-field)] px-4 font-medium ${BUTTON_LOOKS[variant]}`}
      {...props}
    />
  );
}

type TextFieldProps = ComponentProps<'input'> & { label: string; error?: string; hint?: string };

export function TextField({ label, error, hint, className = '', ...props }: TextFieldProps) {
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
        className={`min-h-11 rounded-[var(--radius-field)] border border-border bg-surface px-3 aria-invalid:border-danger ${className}`}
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

function describedBy(id: string, parts: Record<string, boolean>): string | undefined {
  const ids = Object.entries(parts)
    .filter(([, present]) => present)
    .map(([part]) => `${id}-${part}`);
  return ids.length === 0 ? undefined : ids.join(' ');
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  maxLength: number;
  error?: string;
  hint?: string;
};

export function TextArea({ label, error, hint, maxLength, onChange, ...props }: TextAreaProps) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [length, setLength] = useState(0);

  useEffect(() => {
    setLength(ref.current?.value.length ?? 0);
  }, []);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <textarea
        ref={ref}
        id={id}
        maxLength={maxLength}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy(id, { hint: hint !== undefined, count: true, error: error !== undefined })}
        onChange={(event) => {
          setLength(event.target.value.length);
          onChange?.(event);
        }}
        className="min-h-28 rounded-[var(--radius-field)] border border-border bg-surface px-3 py-2 aria-invalid:border-danger"
        {...props}
      />
      <div className="flex justify-between gap-4 text-sm text-muted">
        <p id={`${id}-hint`} className={hint === undefined ? 'hidden' : ''}>
          {hint}
        </p>
        <p id={`${id}-count`} className="ml-auto shrink-0 whitespace-nowrap tabular-nums">
          {length} / {maxLength}
        </p>
      </div>
      {error === undefined ? null : (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

type SelectFieldProps = {
  label: string;
  name: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  error?: string;
};

export function SelectField({ label, name, options, defaultValue, error }: SelectFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy(id, { error: error !== undefined })}
        className="min-h-11 rounded-[var(--radius-field)] border border-border bg-surface px-3 aria-invalid:border-danger"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error === undefined ? null : (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

type RadioGroupProps = {
  legend: string;
  name: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  hint?: string;
  error?: string;
  onSelect?: (value: string) => void;
};

export function RadioGroup({ legend, name, options, defaultValue, hint, error, onSelect }: RadioGroupProps) {
  const id = useId();
  return (
    <fieldset aria-describedby={describedBy(id, { hint: hint !== undefined, error: error !== undefined })}>
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-6">
        {options.map((option) => (
          <label key={option.value} className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name={name}
              value={option.value}
              defaultChecked={option.value === defaultValue}
              onChange={() => onSelect?.(option.value)}
              className="size-4 accent-primary"
            />
            {option.label}
          </label>
        ))}
      </div>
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
    </fieldset>
  );
}

export type BadgeTone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

const BADGE_LOOKS: Readonly<Record<BadgeTone, string>> = {
  accent: 'border-accent text-accent',
  success: 'border-success text-success',
  warning: 'border-warning text-warning',
  danger: 'border-danger text-danger',
  neutral: 'border-border text-muted',
};

export function StatusBadge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border bg-surface px-2 py-0.5 text-sm font-medium ${BADGE_LOOKS[tone]}`}>
      {children}
    </span>
  );
}

type DialogProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
  lightbox?: boolean;
  children: ReactNode;
};

export function Dialog({ open, title, onClose, returnFocus, lightbox = false, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    }
    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      closedby={lightbox ? 'any' : 'closerequest'}
      onClose={() => {
        onClose();
        (returnFocus?.current ?? opener.current)?.focus();
      }}
      className={`m-auto max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-[var(--radius-card)] border border-border bg-surface text-text shadow-[0_4px_12px_rgb(28_36_48/0.15)] ${
        lightbox ? 'max-w-4xl p-4 backdrop:bg-text/80' : 'max-w-lg p-6 backdrop:bg-text/40'
      }`}
    >
      {open ? (
        <div className="flex flex-col gap-4">
          <h2 id={titleId} className="break-words text-xl font-semibold">
            {title}
          </h2>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

type PaginationProps = { page: number; pageCount: number; onPage: (page: number) => void };

export function Pagination({ page, pageCount, onPage }: PaginationProps) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-4">
      <Button type="button" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <p className="text-sm text-muted tabular-nums">
        Page {page} of {pageCount}
      </p>
      <Button type="button" variant="secondary" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="relative overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface"
    >
      {children}
    </div>
  );
}

export function TableSkeleton({ columns }: { columns: number }) {
  return (
    <tbody aria-hidden="true">
      {Array.from({ length: 5 }, (_, row) => (
        <tr key={row} className="border-t border-border">
          {Array.from({ length: columns }, (__, column) => (
            <td key={column} className="px-3 py-3">
              <div className="h-4 rounded bg-primary-soft motion-safe:animate-pulse" />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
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
  const wait = failure.retryAfterSeconds === null ? '' : ` (${formatWait(failure.retryAfterSeconds)})`;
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
