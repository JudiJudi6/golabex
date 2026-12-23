import { createHash, randomBytes } from 'node:crypto';
import { TOKEN_BYTES } from './auth.constants.js';

export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

export function hashToken(token: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(token).digest());
}
