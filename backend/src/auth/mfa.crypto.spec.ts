import { randomBytes } from 'node:crypto';
import {
  decryptSecret,
  deriveRecoveryCodeKey,
  encryptSecret,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  recoveryCodeHash,
} from './mfa.crypto.js';

const key = randomBytes(32);
const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

describe('MFA secret encryption', () => {
  it('V21 stores a ciphertext that does not contain the secret and differs on every call', () => {
    const first = encryptSecret(key, secret);
    const second = encryptSecret(key, secret);
    expect(Buffer.from(first).includes(Buffer.from(secret))).toBe(false);
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false);
    expect(first[0]).toBe(1);
    expect(decryptSecret(key, first)).toBe(secret);
  });

  it('V21 rejects a ciphertext with one changed byte because the GCM tag no longer matches', () => {
    const sealed = encryptSecret(key, secret);
    const last = sealed.length - 1;
    sealed[last] = (sealed[last] ?? 0) ^ 0x01;
    expect(() => decryptSecret(key, sealed)).toThrow();
  });

  it('V21 rejects decryption with a different key and an unknown format version', () => {
    const sealed = encryptSecret(key, secret);
    expect(() => decryptSecret(randomBytes(32), sealed)).toThrow();
    const unknownVersion = Uint8Array.from(sealed);
    unknownVersion[0] = 2;
    expect(() => decryptSecret(key, unknownVersion)).toThrow('Unsupported MFA secret format');
  });
});

describe('MFA recovery codes', () => {
  it('VE28 generates ten distinct codes of 20 base32 characters in groups of five', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}-[a-z2-7]{5}-[a-z2-7]{5}$/);
    }
  });

  it('VE28 normalizes case, dashes and spaces and rejects anything else', () => {
    expect(normalizeRecoveryCode('ABCDE-FGHIJ-KLMNO-PQRST')).toBe('abcdefghijklmnopqrst');
    expect(normalizeRecoveryCode(' abcde fghij klmno pqrst ')).toBe('abcdefghijklmnopqrst');
    expect(normalizeRecoveryCode('abcde-fghij-klmno-pqrs1')).toBeNull();
    expect(normalizeRecoveryCode('abcde-fghij-klmno')).toBeNull();
  });

  it('VE28 hashes codes with a key derived from the MFA key, not with the key itself', () => {
    const recoveryKey = deriveRecoveryCodeKey(key);
    expect(recoveryKey.equals(key)).toBe(false);
    const hash = recoveryCodeHash(recoveryKey, 'abcdefghijklmnopqrst');
    expect(Buffer.from(hash).equals(Buffer.from(recoveryCodeHash(recoveryKey, 'abcdefghijklmnopqrst')))).toBe(true);
    expect(Buffer.from(hash).equals(Buffer.from(recoveryCodeHash(deriveRecoveryCodeKey(randomBytes(32)), 'abcdefghijklmnopqrst')))).toBe(false);
  });
});
