import { codeToMessage, type ErrorCodeName, isErrorCode } from './error-messages';

export type FieldError = { field: string; code: string };

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCodeName,
    readonly requestId: string | null,
    readonly fields: FieldError[] = [],
    readonly details: Record<string, unknown> = {},
  ) {
    super(codeToMessage[code]);
  }

  get retryAfterSeconds(): number | null {
    const value = this.details['retryAfterSeconds'];
    return typeof value === 'number' ? value : null;
  }
}

type LockManagerLike = { request<T>(name: string, callback: () => Promise<T>): Promise<T> };

export type ApiClientDeps = { fetch: typeof fetch; locks?: LockManagerLike };

const API_PREFIX = '/api/v1';
const REFRESH_PATH = '/auth/refresh';
const NO_RETRY_PATHS = new Set(['/auth/login', '/auth/mfa/verify', REFRESH_PATH]);

export function createApiClient(deps: ApiClientDeps) {
  let refreshing: Promise<ApiFailure | null> | null = null;

  async function send(path: string, method: string, body: unknown): Promise<Response> {
    const json = body !== undefined && !(body instanceof FormData);
    return deps.fetch(`${API_PREFIX}${path}`, {
      method,
      credentials: 'same-origin',
      headers: json ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  }

  async function refreshOnce(): Promise<ApiFailure | null> {
    const run = async () => {
      const response = await send(REFRESH_PATH, 'POST', undefined);
      return response.ok ? null : failureOf(response);
    };
    refreshing ??= (deps.locks === undefined ? run() : deps.locks.request('gx-refresh', run)).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function request<T>(method: string, path: string, body?: unknown, optionalSession = false): Promise<T> {
    let response = await send(path, method, body);
    if (response.status === 401 && !NO_RETRY_PATHS.has(path)) {
      const failure = await failureOf(response);
      if (failure.code !== 'UNAUTHENTICATED') {
        throw failure;
      }
      const refreshFailure = await refreshOnce();
      if (refreshFailure !== null && !optionalSession) {
        throw refreshFailure.status === 401 ? failure : refreshFailure;
      }
      response = await send(path, method, body);
    }
    if (!response.ok) {
      throw await failureOf(response);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  return {
    get: <T>(path: string) => request<T>('GET', path),
    getWithOptionalSession: <T>(path: string) => request<T>('GET', path, undefined, true),
    post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
    patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
    postForm: <T>(path: string, form: FormData) => request<T>('POST', path, form),
    delete: (path: string) => request<void>('DELETE', path),
  };
}

async function failureOf(response: Response): Promise<ApiFailure> {
  const payload = (await response.json().catch(() => null)) as { error?: Record<string, unknown> } | null;
  const error = payload?.error ?? {};
  const code = isErrorCode(error['code']) ? error['code'] : 'INTERNAL_ERROR';
  return new ApiFailure(
    response.status,
    code,
    typeof error['requestId'] === 'string' ? error['requestId'] : null,
    Array.isArray(error['fields']) ? (error['fields'] as FieldError[]) : [],
    typeof error['details'] === 'object' && error['details'] !== null ? (error['details'] as Record<string, unknown>) : {},
  );
}

export const api = createApiClient({
  fetch: (input, init) => globalThis.fetch(input, init),
  locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
});
