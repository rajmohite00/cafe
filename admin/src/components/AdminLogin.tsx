'use client';

import { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { API_URL } from '@/lib/adminApi';
import styles from '@/app/page.module.css';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  lastLoginAt?: string | null;
}

interface AdminLoginProps {
  onSuccess: (token: string, user: AdminUser) => void;
}

export default function AdminLogin({ onSuccess }: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your admin email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Authentication failed.');
      }
      if (data.user?.role !== 'admin') {
        throw new Error('This account does not have admin privileges.');
      }
      onSuccess(data.token, data.user);
    } catch (err: any) {
      setError(err.message || 'Could not sign in. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.authWrap}>
      <div className={styles.authCard}>
        <div className={styles.authHeader}>
          <span className={styles.logoGold}>✦</span>
          <div>
            <div className={styles.logoName}>Raj&apos;s Cafe</div>
            <div className={styles.logoSub}>Secure Admin Portal</div>
          </div>
        </div>

        <h1 className={styles.authTitle}>Admin Sign In</h1>
        <p className={styles.authSub}>
          Authenticated access only. Real-time orders, bookings, and store controls are protected.
        </p>

        {error && <div className={styles.authError}>⚠ {error}</div>}

        <form onSubmit={handleSubmit} className={styles.authForm}>
          <div className={styles.editField}>
            <label className={styles.editLabel} htmlFor="admin-email">Admin Email</label>
            <input
              id="admin-email"
              type="email"
              className={styles.editInput}
              placeholder="admin@rajscafe.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className={styles.editField}>
            <label className={styles.editLabel} htmlFor="admin-password">Password</label>
            <div className={styles.passWrap}>
              <input
                id="admin-password"
                type={showPass ? 'text' : 'password'}
                className={styles.editInput}
                style={{ paddingRight: '2.5rem' }}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className={styles.passToggle}
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button type="submit" className={styles.primaryBtn} style={{ justifyContent: 'center', marginTop: '0.5rem' }} disabled={loading}>
            <Lock size={15} />
            {loading ? 'Verifying…' : 'Sign In to Admin Panel'}
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginTop: '1.5rem', fontSize: '0.75rem', color: 'var(--muted)' }}>
          <ShieldCheck size={14} color="var(--gold)" />
          <span>JWT Role-Protected · Encrypted Session</span>
        </div>
      </div>
    </div>
  );
}
