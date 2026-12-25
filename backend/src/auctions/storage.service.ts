import { Injectable, Logger } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { AppConfig } from '../config/app-config.js';
import {
  SIGNED_URL_CACHE_SIZE,
  SIGNED_URL_REUSE_MARGIN_MS,
  SIGNED_URL_TTL_SECONDS,
  STORAGE_TIMEOUT_MS,
} from './auctions.constants.js';

type SignedEntry = { url: string; expiresAt: number };

type SignResult = { path?: unknown; signedURL?: unknown };

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly signed = new Map<string, SignedEntry>();

  constructor(private readonly config: AppConfig) {}

  async upload(storageKey: string, body: Buffer): Promise<void> {
    const response = await this.call('upload', storageKey, `object/${this.config.storage.bucket}/${storageKey}`, {
      method: 'POST',
      headers: { 'content-type': 'image/webp', 'x-upsert': 'false' },
      body: new Uint8Array(body),
    });
    if (response === null) {
      throw new ApiError('STORAGE_UNAVAILABLE');
    }
  }

  async remove(storageKeys: string[]): Promise<boolean> {
    if (storageKeys.length === 0) {
      return true;
    }
    const response = await this.call('remove', storageKeys.join(','), `object/${this.config.storage.bucket}`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: storageKeys }),
    });
    return response !== null;
  }

  async signedUrls(storageKeys: string[]): Promise<Map<string, string | null>> {
    const now = Date.now();
    const urls = new Map<string, string | null>();
    const missing: string[] = [];
    for (const key of new Set(storageKeys)) {
      const cached = this.signed.get(key);
      if (cached !== undefined && cached.expiresAt - now > SIGNED_URL_REUSE_MARGIN_MS) {
        urls.set(key, cached.url);
      } else {
        this.signed.delete(key);
        urls.set(key, null);
        missing.push(key);
      }
    }
    if (missing.length === 0) {
      return urls;
    }
    const response = await this.call('sign', missing.join(','), `object/sign/${this.config.storage.bucket}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expiresIn: SIGNED_URL_TTL_SECONDS, paths: missing }),
    });
    const results = response === null ? [] : await parseSignResults(response);
    const expiresAt = now + SIGNED_URL_TTL_SECONDS * 1000;
    for (const result of results) {
      if (typeof result.path === 'string' && typeof result.signedURL === 'string' && urls.has(result.path)) {
        const url = `${this.config.storage.url}/storage/v1${result.signedURL}`;
        urls.set(result.path, url);
        this.remember(result.path, { url, expiresAt });
      }
    }
    return urls;
  }

  private remember(key: string, entry: SignedEntry): void {
    if (this.signed.size >= SIGNED_URL_CACHE_SIZE) {
      const oldest = this.signed.keys().next().value;
      if (oldest !== undefined) {
        this.signed.delete(oldest);
      }
    }
    this.signed.set(key, entry);
  }

  private async call(
    operation: keyof typeof STORAGE_TIMEOUT_MS,
    storageKey: string,
    path: string,
    init: { method: string; headers: Record<string, string>; body: string | Uint8Array },
  ): Promise<Response | null> {
    const started = Date.now();
    const { serviceRoleKey, url } = this.config.storage;
    try {
      const response = await fetch(`${url}/storage/v1/${path}`, {
        ...init,
        headers: { ...init.headers, authorization: `Bearer ${serviceRoleKey}`, apikey: serviceRoleKey },
        signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS[operation]),
      });
      if (response.ok) {
        return response;
      }
      this.logger.warn({ operation, storageKey, status: response.status, ms: Date.now() - started }, 'Storage request rejected');
    } catch (error) {
      const reason = error instanceof Error ? error.name : 'unknown';
      this.logger.warn({ operation, storageKey, reason, ms: Date.now() - started }, 'Storage request failed');
    }
    return null;
  }
}

async function parseSignResults(response: Response): Promise<SignResult[]> {
  try {
    const body: unknown = await response.json();
    return Array.isArray(body) ? (body as SignResult[]) : [];
  } catch {
    return [];
  }
}
