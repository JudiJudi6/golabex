'use client';

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiFailure } from './api-client';

export type Me = {
  id: string;
  email: string;
  displayName: string;
  role: 'BUYER' | 'BREEDER' | 'ADMIN';
  mfaEnabled: boolean;
  mfaSession: boolean;
};

type AuthState = {
  status: 'loading' | 'guest' | 'user';
  me: Me | null;
  reload: () => Promise<Me | null>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<AuthState['status']>('loading');

  const reload = useCallback(async () => {
    try {
      const current = await api.get<Me>('/auth/me');
      setMe(current);
      setStatus('user');
      return current;
    } catch (error) {
      if (isSignedOut(error)) {
        setMe(null);
        setStatus('guest');
      } else {
        setStatus((current) => (current === 'loading' ? 'guest' : current));
      }
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      if (!isSignedOut(error)) {
        throw error;
      }
    }
    window.location.assign('/');
  }, []);

  useEffect(() => {
    void reload();
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reload]);

  const value = useMemo(() => ({ status, me, reload, logout }), [status, me, reload, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function isSignedOut(error: unknown): boolean {
  return error instanceof ApiFailure && error.code === 'UNAUTHENTICATED';
}

export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (state === null) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return state;
}
