import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import {
  MFA_IV_BYTES,
  MFA_SECRET_FORMAT_VERSION,
  MFA_TAG_BYTES,
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_GROUP_LENGTH,
  RECOVERY_CODE_KEY_INFO,
  RECOVERY_CODE_LENGTH,
} from './auth.constants.js';

const CIPHER = 'aes-256-gcm';
const HEADER_BYTES = 1 + MFA_IV_BYTES + MFA_TAG_BYTES;
const RECOVERY_CODE_PATTERN = new RegExp(`^[${RECOVERY_CODE_ALPHABET}]{${RECOVERY_CODE_LENGTH}}$`);

export function encryptSecret(key: Buffer, secret: string): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(MFA_IV_BYTES);
  const cipher = createCipheriv(CIPHER, key, iv, { authTagLength: MFA_TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const sealed = Buffer.concat([Buffer.from([MFA_SECRET_FORMAT_VERSION]), iv, cipher.getAuthTag(), ciphertext]);
  return new Uint8Array(sealed);
}

export function decryptSecret(key: Buffer, sealed: Uint8Array): string {
  const bytes = Buffer.from(sealed);
  if (bytes.length <= HEADER_BYTES || bytes[0] !== MFA_SECRET_FORMAT_VERSION) {
    throw new Error('Unsupported MFA secret format');
  }
  const iv = bytes.subarray(1, 1 + MFA_IV_BYTES);
  const tag = bytes.subarray(1 + MFA_IV_BYTES, HEADER_BYTES);
  const decipher = createDecipheriv(CIPHER, key, iv, { authTagLength: MFA_TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(bytes.subarray(HEADER_BYTES)), decipher.final()]).toString('utf8');
}

export function deriveRecoveryCodeKey(key: Buffer): Buffer {
  return Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), RECOVERY_CODE_KEY_INFO, 32));
}

export function generateRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const characters = Array.from(randomBytes(RECOVERY_CODE_LENGTH), (byte) => RECOVERY_CODE_ALPHABET[byte & 31]);
    const groups: string[] = [];
    for (let start = 0; start < RECOVERY_CODE_LENGTH; start += RECOVERY_CODE_GROUP_LENGTH) {
      groups.push(characters.slice(start, start + RECOVERY_CODE_GROUP_LENGTH).join(''));
    }
    return groups.join('-');
  });
}

export function normalizeRecoveryCode(input: string): string | null {
  const normalized = input.toLowerCase().replace(/[\s-]/g, '');
  return RECOVERY_CODE_PATTERN.test(normalized) ? normalized : null;
}

export function recoveryCodeHash(recoveryKey: Buffer, normalizedCode: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHmac('sha256', recoveryKey).update(normalizedCode).digest());
}
