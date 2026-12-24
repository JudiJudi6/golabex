import type { Me } from './auth-context';

export const SECURITY_PATH = '/account/security';
export const MFA_SETUP_PATH = `${SECURITY_PATH}?setup=required`;

export function afterLoginPath(result: { mfaRequired: boolean }, next: string): string {
  return result.mfaRequired ? `/login/mfa?next=${encodeURIComponent(next)}` : next;
}

export function adminMfaRedirect(me: Pick<Me, 'role' | 'mfaEnabled'> | null, pathname: string): string | null {
  if (me === null || me.role !== 'ADMIN' || me.mfaEnabled || pathname === SECURITY_PATH) {
    return null;
  }
  return MFA_SETUP_PATH;
}
