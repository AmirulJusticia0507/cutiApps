'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import {
  api,
  clearSession,
  getStoredUser,
  getToken,
  setSession,
  updateStoredUser,
  type User,
} from './api';

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (nomorWA: string, password: string, captchaToken: string, captchaAnswer: number) => Promise<User>;
  acceptSession: (token: string, user: User) => void;
  logout: () => void;
  refresh: () => Promise<User | null>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return null;
    }
    try {
      const me = await api<User>('/auth/me');
      updateStoredUser(me);
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    const stored = getStoredUser();
    if (stored) setUser(stored);
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(refreshWhenVisible, 60_000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refresh]);

  const login = useCallback(async (nomorWA: string, password: string, captchaToken: string, captchaAnswer: number) => {
    const res = await api<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: { nomor_wa: nomorWA, password, captcha_token: captchaToken, captcha_answer: captchaAnswer },
    });
    setSession(res.token, res.user);
    setUser(res.user);
    return res.user;
  }, []);

  const acceptSession = useCallback((token: string, nextUser: User) => {
    setSession(token, nextUser);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
    if (typeof window !== 'undefined') window.location.href = '/login';
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, acceptSession, logout, refresh }),
    [user, loading, login, acceptSession, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return ctx;
}
