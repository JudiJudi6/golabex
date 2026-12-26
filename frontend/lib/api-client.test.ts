import { ApiFailure, createApiClient } from './api-client';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const unauthenticated = () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r1' } });

describe('api client', () => {
  it('refreshes once after a 401 and repeats the request', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { id: 'u1' }));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.get('/auth/me')).resolves.toEqual({ id: 'u1' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/auth/me', '/api/v1/auth/refresh', '/api/v1/auth/me']);
  });

  it('shares one refresh between parallel requests and runs it under the gx-refresh lock', async () => {
    const lockNames: string[] = [];
    const locks = {
      request: <T>(name: string, callback: () => Promise<T>) => {
        lockNames.push(name);
        return callback();
      },
    };
    let refreshes = 0;
    const fetchMock = jest.fn((url: RequestInfo | URL) => {
      if (url === '/api/v1/auth/refresh') {
        refreshes += 1;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(refreshes === 0 ? unauthenticated() : json(200, { ok: true }));
    });
    const client = createApiClient({ fetch: fetchMock, locks });
    await Promise.all([client.get('/auth/me'), client.get('/auth/me')]);
    expect(refreshes).toBe(1);
    expect(lockNames).toEqual(['gx-refresh']);
  });

  it('gives up with UNAUTHENTICATED when the refresh fails', async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockImplementation(() => Promise.resolve(unauthenticated()));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.get('/auth/me')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/auth/me', '/api/v1/auth/refresh']);
  });

  it('VX18 repeats an optional-session read once as a guest after the refresh fails', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(json(200, { id: 'a1', isOwner: false }));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.getWithOptionalSession('/auctions/a1')).resolves.toEqual({ id: 'a1', isOwner: false });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/auctions/a1', '/api/v1/auth/refresh', '/api/v1/auctions/a1']);
  });

  it('VX18 gives up on an optional-session read when the repeated request is still rejected', async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockImplementation(() => Promise.resolve(unauthenticated()));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.getWithOptionalSession('/auctions/a1')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('VX15 does not refresh and repeat a step-up request rejected for a wrong password', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValue(json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r3' } }));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.post('/account/mfa/setup', { currentPassword: 'wrong' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('VX15 does not refresh after a rejected MFA verification', async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(unauthenticated());
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.post('/auth/mfa/verify', { code: '123456' })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not refresh after a failed login', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValue(json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r2' } }));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.post('/auth/login', { email: 'a@b.c', password: 'x' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
      requestId: 'r2',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('VX14 refreshes and repeats logout after the access token expired', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.post('/auth/logout')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/auth/logout', '/api/v1/auth/refresh', '/api/v1/auth/logout']);
  });

  it.each([
    [429, 'TOO_MANY_REQUESTS'],
    [503, 'SERVICE_BUSY'],
  ])('VX14 reports a logout stopped by a %s refresh instead of treating the user as signed out', async (status, code) => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(json(status, { error: { code, message: 'x', requestId: 'r5' } }));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.post('/auth/logout')).rejects.toMatchObject({ status, code });
  });

  it('exposes fields, details and an unknown code as INTERNAL_ERROR', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValueOnce(
        json(429, { error: { code: 'TOO_MANY_REQUESTS', message: 'x', requestId: 'r3', details: { retryAfterSeconds: 30 } } }),
      )
      .mockResolvedValueOnce(json(500, { error: { code: 'NOT_A_CODE', requestId: 'r4' } }))
      .mockResolvedValueOnce(new Response('<html>', { status: 502 }));
    const client = createApiClient({ fetch: fetchMock });
    const throttled = await client.post('/auth/register', {}).catch((error: unknown) => error);
    expect(throttled).toBeInstanceOf(ApiFailure);
    expect((throttled as ApiFailure).retryAfterSeconds).toBe(30);
    await expect(client.get('/x')).rejects.toMatchObject({ code: 'INTERNAL_ERROR', requestId: 'r4' });
    await expect(client.get('/y')).rejects.toMatchObject({ code: 'INTERNAL_ERROR', status: 502, requestId: null });
  });

  it('sends JSON with same-origin credentials', async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(new Response(null, { status: 204 }));
    await createApiClient({ fetch: fetchMock }).post('/auth/logout');
    await createApiClient({ fetch: fetchMock }).post('/auth/verify-email', { token: 't' });
    const init = fetchMock.mock.calls[1]?.[1];
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', body: '{"token":"t"}' });
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('sends PATCH with a JSON body through the same refresh path', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { displayName: 'Anna' }));
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.patch('/account/profile', { displayName: 'Anna' })).resolves.toEqual({ displayName: 'Anna' });
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({ method: 'PATCH', body: '{"displayName":"Anna"}' });
  });

  it('sends a photo form without a JSON content type and repeats it after a refresh', async () => {
    const fetchMock = jest
      .fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>()
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(201, { photos: [{ id: 'p1', url: null }] }));
    const form = new FormData();
    form.append('photos', new Blob(['x'], { type: 'image/png' }), 'a.png');
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.postForm('/auctions/a1/photos', form)).resolves.toEqual({ photos: [{ id: 'p1', url: null }] });
    const repeated = fetchMock.mock.calls[2]?.[1];
    expect(repeated?.body).toBe(form);
    expect(repeated?.headers).toEqual({ Accept: 'application/json' });
  });

  it('sends DELETE and resolves a 204 without a body', async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(new Response(null, { status: 204 }));
    await expect(createApiClient({ fetch: fetchMock }).delete('/auctions/a1/photos/p1')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]).toEqual([
      '/api/v1/auctions/a1/photos/p1',
      { method: 'DELETE', credentials: 'same-origin', headers: { Accept: 'application/json' }, body: undefined },
    ]);
  });
});
