import { adminMfaRedirect, afterLoginPath, MFA_SETUP_PATH } from './auth-routing';

describe('auth routing', () => {
  it('VX15 sends a login that needs MFA to the second step and keeps the next path', () => {
    expect(afterLoginPath({ mfaRequired: true }, '/auctions/42')).toBe('/login/mfa?next=%2Fauctions%2F42');
    expect(afterLoginPath({ mfaRequired: false }, '/auctions/42')).toBe('/auctions/42');
  });

  it('VX15 redirects an admin without MFA to the security page from every other page', () => {
    const admin = { role: 'ADMIN' as const, mfaEnabled: false };
    expect(adminMfaRedirect(admin, '/')).toBe(MFA_SETUP_PATH);
    expect(adminMfaRedirect(admin, '/admin/users')).toBe(MFA_SETUP_PATH);
    expect(adminMfaRedirect(admin, '/account/security')).toBeNull();
  });

  it('VX15 leaves admins with MFA, other roles and guests where they are', () => {
    expect(adminMfaRedirect({ role: 'ADMIN', mfaEnabled: true }, '/')).toBeNull();
    expect(adminMfaRedirect({ role: 'BUYER', mfaEnabled: false }, '/')).toBeNull();
    expect(adminMfaRedirect(null, '/')).toBeNull();
  });
});
