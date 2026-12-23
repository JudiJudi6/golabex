'use client';

import { useState } from 'react';
import { ApiFailure } from './api-client';
import { fieldErrors } from './field-messages';

export function useSubmit<T>(action: () => Promise<T>, onSuccess: (result: T) => void) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);

  async function submit(event: { preventDefault(): void; currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setFailure(null);
    try {
      onSuccess(await action());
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

  return { pending, failure, errors: fieldErrors(failure?.fields ?? []), submit };
}
