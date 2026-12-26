'use client';

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api-client';
import { isOtherAccount, isSignedOut, type SessionStatus, statusAfterFailedCheck } from './session-state';

export type Me = {
  id: string;
  email: string;
  displayName: string;
  role: 'BUYER' | 'BREEDER' | 'ADMIN';
  mfaEnabled: boolean;
  mfaSession: boolean;
};

type AuthState = {
  status: SessionStatus;
  me: Me | null;
  reload: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<SessionStatus>('loading');
  const shownId = useRef<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const current = await api.get<Me>('/auth/me');
      if (isOtherAccount(shownId.current, current.id)) {
        window.location.reload();
        return;
      }
      shownId.current = current.id;
      setMe(current);
      setStatus('user');
    } catch (error) {
      if (isSignedOut(error)) {
        setMe(null);
      }
      setStatus((current) => statusAfterFailedCheck(current, error));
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

export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (state === null) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return state;
}
