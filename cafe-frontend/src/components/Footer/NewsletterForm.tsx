'use client';

import { useState } from 'react';
import { validateEmail } from '@/lib/validation';
import styles from './Footer.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export default function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateEmail(email);
    if (!check.valid) {
      setStatus('error');
      setMessage(check.error);
      return;
    }

    setStatus('loading');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/api/data/subscribers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: check.email }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Subscription failed.');
      }
      setStatus('success');
      setMessage(data.message || 'Subscribed! Welcome to Raj\'s Cafe.');
      setEmail('');
    } catch (err: any) {
      setStatus('error');
      setMessage(err.message || 'Could not subscribe right now.');
    }
  };

  return (
    <div>
      <form className={styles.newsletterForm} onSubmit={handleSubmit}>
        <input
          type="email"
          placeholder="your@email.com"
          className={styles.newsletterInput}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          aria-label="Email for newsletter"
        />
        <button type="submit" className={styles.newsletterBtn} disabled={status === 'loading'}>
          {status === 'loading' ? '...' : 'Subscribe'}
        </button>
      </form>
      {message && (
        <p style={{ fontSize: '0.75rem', marginTop: '0.45rem', color: status === 'error' ? '#fca5a5' : '#86efac' }}>
          {message}
        </p>
      )}
    </div>
  );
}
