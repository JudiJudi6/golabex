import { passwordPolicyViolations } from './password-policy.js';

describe('password policy', () => {
  it('V16 rejects a password shorter than 12 characters', () => {
    expect(passwordPolicyViolations('short-pass1', 'jan.kowalski@example.com')).toEqual(['passwordTooShort']);
  });

  it('V16 counts code points, so 12 emoji are long enough', () => {
    expect(passwordPolicyViolations('🐦'.repeat(12), 'jan.kowalski@example.com')).toEqual([]);
  });

  it('V16 rejects a password longer than 128 characters', () => {
    expect(passwordPolicyViolations('a1'.repeat(65), 'jan.kowalski@example.com')).toEqual(['passwordTooLong']);
  });

  it('V16 rejects a password from the common password list regardless of case', () => {
    expect(passwordPolicyViolations('UnBelievable', 'jan.kowalski@example.com')).toEqual(['passwordTooCommon']);
  });

  it('V16 rejects a password containing the email local part of 4 or more characters', () => {
    expect(passwordPolicyViolations('my-JANKOWALSKI-pigeons', 'jankowalski@example.com')).toEqual([
      'passwordContainsEmail',
    ]);
    expect(passwordPolicyViolations('jan-loves-pigeons', 'jan@example.com')).toEqual([]);
    expect(passwordPolicyViolations('a-quiet-racing-loft', 'a@example.com')).toEqual([]);
    expect(passwordPolicyViolations('janek-racing-loft', 'janek@example.com')).toEqual(['passwordContainsEmail']);
  });

  it('V16 accepts a long unique passphrase', () => {
    expect(passwordPolicyViolations('blue racing pigeon over Krakow', 'jan.kowalski@example.com')).toEqual([]);
  });
});
