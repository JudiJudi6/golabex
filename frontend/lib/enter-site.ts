import { api } from './api-client';
import type { Me } from './auth-context';
import { landingPath } from './payments';

export async function enterSite(next: string): Promise<void> {
  const me = await api.get<Me>('/auth/me').catch(() => null);
  window.location.replace(await landingPath(next, me));
}
