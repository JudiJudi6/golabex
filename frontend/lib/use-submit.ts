'use client';

import { useState } from 'react';
import { ApiFailure } from './api-client';
import { fieldErrors, type FieldMessageOverrides } from './field-messages';

export type FormValues = Readonly<Partial<Record<string, string>>>;

export function formValues(data: FormData): FormValues {
  const values: Record<string, string> = {};
  data.forEach((value, name) => {
    if (typeof value === 'string') {
      values[name] = value;
    }
  });
  return values;
}

export function useSubmit<T>(
  action: (values: FormValues) => Promise<T>,
  onSuccess: (result: T) => void,
  fieldMessages: FieldMessageOverrides = {},
) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [values, setValues] = useState<FormValues>({});

  async function submit(event: { preventDefault(): void; currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitted = formValues(new FormData(form));
    setValues(submitted);
    setPending(true);
    setFailure(null);
    try {
      onSuccess(await action(submitted));
    } catch (error) {
      const apiFailure = error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null);
      setFailure(apiFailure);
      const firstField = apiFailure.fields[0]?.field;
      if (firstField !== undefined) {
        form.querySelector<HTMLElement>(`[name="${CSS.escape(firstField)}"]`)?.focus();
      }
    } finally {
      setPending(false);
    }
  }

  return { pending, failure, values, errors: fieldErrors(failure?.fields ?? [], fieldMessages), submit };
}
