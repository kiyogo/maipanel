import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { authApi } from '../api/endpoints';

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface AuthCtx {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  updateProfile: (data: { name?: string; email?: string; password?: string }) => Promise<User>;
  logout: () => void;
  isLoggedIn: boolean;
}

const AuthContext = createContext<AuthCtx | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const savedToken =
      localStorage.getItem('minepanel_token') ||
      sessionStorage.getItem('minepanel_token');
    const savedUser =
      localStorage.getItem('minepanel_user') ||
      sessionStorage.getItem('minepanel_user');

    if (savedToken && savedUser) {
      setToken(savedToken);
      try {
        setUser(JSON.parse(savedUser));
      } catch {}

      authApi
        .getProfile()
        .then((res) => {
          if (res.data && res.data.email) {
            setUser(res.data);
            if (localStorage.getItem('minepanel_token')) {
              localStorage.setItem('minepanel_user', JSON.stringify(res.data));
            } else {
              sessionStorage.setItem('minepanel_user', JSON.stringify(res.data));
            }
          }
        })
        .catch(() => {
          localStorage.removeItem('minepanel_token');
          localStorage.removeItem('minepanel_user');
          sessionStorage.removeItem('minepanel_token');
          sessionStorage.removeItem('minepanel_user');
          setToken(null);
          setUser(null);
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, []);

  const login = useCallback(
    async (rawEmail: string, password: string, rememberMe = true) => {
      const email = (rawEmail || '').trim();
      const res = await authApi.login(email, password);
      const data = res.data;
      setToken(data.access_token);
      setUser(data.user);

      localStorage.removeItem('minepanel_token');
      localStorage.removeItem('minepanel_user');
      sessionStorage.removeItem('minepanel_token');
      sessionStorage.removeItem('minepanel_user');

      const storage = rememberMe ? localStorage : sessionStorage;
      storage.setItem('minepanel_token', data.access_token);
      storage.setItem('minepanel_user', JSON.stringify(data.user));
    },
    [],
  );

  const updateProfile = useCallback(
    async (payload: { name?: string; email?: string; password?: string }) => {
      const res = await authApi.updateProfile(payload);
      const updatedUser: User = res.data;
      setUser(updatedUser);
      if (localStorage.getItem('minepanel_token')) {
        localStorage.setItem('minepanel_user', JSON.stringify(updatedUser));
      } else {
        sessionStorage.setItem('minepanel_user', JSON.stringify(updatedUser));
      }
      return updatedUser;
    },
    [],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('minepanel_token');
    localStorage.removeItem('minepanel_user');
    sessionStorage.removeItem('minepanel_token');
    sessionStorage.removeItem('minepanel_user');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        updateProfile,
        logout,
        isLoggedIn: !!token,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải dùng trong AuthProvider');
  return ctx;
};
