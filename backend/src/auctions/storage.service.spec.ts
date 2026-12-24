import { Logger } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { AppConfig } from '../config/app-config.js';
import { SIGNED_URL_CACHE_SIZE } from './auctions.constants.js';
import { StorageService } from './storage.service.js';

const STORAGE_URL = 'https://project.supabase.co';
const SERVICE_KEY = `sb_secret_${'k'.repeat(31)}`;
const MINUTE_MS = 60_000;

const config = { storage: { url: STORAGE_URL, serviceRoleKey: SERVICE_KEY, bucket: 'pigeon-photos' } } as unknown as AppConfig;

function signResponse(paths: string[]): Response {
  return new Response(
    JSON.stringify(paths.map((path) => ({ error: null, path, signedURL: `/object/sign/pigeon-photos/${path}?token=t-${path}` }))),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function requestedPaths(init: RequestInit | undefined): string[] {
  return (JSON.parse(init?.body as string) as { paths: string[] }).paths;
}

describe('StorageService', () => {
  let fetchMock: jest.SpyInstance;
  let now: number;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    now = Date.parse('2026-12-24T12:00:00.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    fetchMock = jest.spyOn(globalThis, 'fetch');
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('VX19 uploads with x-upsert false and sends the service key only in headers', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await new StorageService(config).upload('a1/p1.webp', Buffer.from('webp'));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe(`${STORAGE_URL}/storage/v1/object/pigeon-photos/a1/p1.webp`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      'content-type': 'image/webp',
      'x-upsert': 'false',
      authorization: `Bearer ${SERVICE_KEY}`,
      apikey: SERVICE_KEY,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(url).not.toContain(SERVICE_KEY);
  });

  it('VX19 turns a rejected or failed upload into STORAGE_UNAVAILABLE and logs no secret', async () => {
    const storage = new StorageService(config);
    fetchMock.mockResolvedValueOnce(new Response('{"error":"Payload too large"}', { status: 413 }));
    await expect(storage.upload('a1/p1.webp', Buffer.from('webp'))).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' });
    fetchMock.mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'));
    await expect(storage.upload('a1/p2.webp', Buffer.from('webp'))).rejects.toBeInstanceOf(ApiError);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SERVICE_KEY);
    expect(JSON.stringify(warn.mock.calls)).toContain('a1/p2.webp');
  });

  it('VX19 deletes by prefixes and reports a failure without throwing', async () => {
    const storage = new StorageService(config);
    fetchMock.mockResolvedValueOnce(new Response('[]', { status: 200 }));
    expect(await storage.remove(['a1/p1.webp', 'a1/p2.webp'])).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${STORAGE_URL}/storage/v1/object/pigeon-photos`);
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(init.body as string)).toEqual({ prefixes: ['a1/p1.webp', 'a1/p2.webp'] });
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    expect(await storage.remove(['a1/p3.webp'])).toBe(false);
    expect(await storage.remove([])).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('VX19 signs once, reuses the URL within a minute and signs again near expiry', async () => {
    const storage = new StorageService(config);
    fetchMock.mockImplementation((_url, init: RequestInit) => Promise.resolve(signResponse(requestedPaths(init))));
    const first = await storage.signedUrls(['a1/p1.webp']);
    expect(first.get('a1/p1.webp')).toBe(`${STORAGE_URL}/storage/v1/object/sign/pigeon-photos/a1/p1.webp?token=t-a1/p1.webp`);
    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({ expiresIn: 300, paths: ['a1/p1.webp'] });
    now += MINUTE_MS;
    await storage.signedUrls(['a1/p1.webp']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    now += 3 * MINUTE_MS + 1;
    await storage.signedUrls(['a1/p1.webp']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('VX19 returns null instead of failing when signing is rejected, times out or answers garbage', async () => {
    const storage = new StorageService(config);
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 }));
    expect(await storage.signedUrls(['a1/p1.webp'])).toEqual(new Map([['a1/p1.webp', null]]));
    fetchMock.mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'));
    expect(await storage.signedUrls(['a1/p1.webp'])).toEqual(new Map([['a1/p1.webp', null]]));
    fetchMock.mockResolvedValueOnce(new Response('not json', { status: 200 }));
    expect(await storage.signedUrls(['a1/p1.webp'])).toEqual(new Map([['a1/p1.webp', null]]));
  });

  it('VX19 ignores signed URLs for paths it did not ask for', async () => {
    const storage = new StorageService(config);
    fetchMock.mockResolvedValueOnce(signResponse(['other-auction/p9.webp']));
    const urls = await storage.signedUrls(['a1/p1.webp']);
    expect([...urls.entries()]).toEqual([['a1/p1.webp', null]]);
  });

  it('VX19 keeps at most the configured number of cached URLs and drops the oldest first', async () => {
    const storage = new StorageService(config);
    fetchMock.mockImplementation((_url, init: RequestInit) => Promise.resolve(signResponse(requestedPaths(init))));
    const keys = Array.from({ length: SIGNED_URL_CACHE_SIZE + 1 }, (_, index) => `a/${index}.webp`);
    await storage.signedUrls(keys);
    fetchMock.mockClear();
    await storage.signedUrls([keys.at(-1) as string]);
    expect(fetchMock).not.toHaveBeenCalled();
    await storage.signedUrls([keys[0] as string]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
