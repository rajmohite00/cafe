'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, phone: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

function normalizeUser(u: any): User {
  return {
    id: String(u.id || u._id),
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role || 'customer',
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    localStorage.removeItem('cafe_token');
    localStorage.removeItem('cafe_user');
    setToken(null);
    setUser(null);
  }, []);

  const persist = useCallback((t: string, u: any) => {
    const normalized = normalizeUser(u);
    localStorage.setItem('cafe_token', t);
    localStorage.setItem('cafe_user', JSON.stringify(normalized));
    setToken(t);
    setUser(normalized);
  }, []);

  // Verify stored JWT with backend on mount so expired/tampered sessions never linger
  useEffect(() => {
    const verify = async () => {
      const storedToken = localStorage.getItem('cafe_token');
      const storedUser = localStorage.getItem('cafe_user');
      if (!storedToken) {
        setLoading(false);
        return;
      }
      if (storedUser) {
        try {
          setToken(storedToken);
          setUser(normalizeUser(JSON.parse(storedUser)));
        } catch {
          // ignore corrupt JSON
        }
      }
      try {
        const res = await fetch(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${storedToken}` },
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          logout();
          return;
        }
        const data = await res.json();
        if (res.ok && data.success && data.user) {
          persist(storedToken, data.user);
        }
      } catch {
        // Keep cached user on temporary offline network error
      } finally {
        setLoading(false);
      }
    };
    verify();
  }, [logout, persist]);

  const login = async (email: string, password: string) => {
    const res = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      persist(data.token, data.user);
      return;
    }
    throw new Error(data.message || 'Invalid email or password.');
  };

  const register = async (name: string, email: string, phone: string, password: string) => {
    const res = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        password,
      }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      persist(data.token, data.user);
      return;
    }
    throw new Error(data.message || 'Registration failed. Please try again.');
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
