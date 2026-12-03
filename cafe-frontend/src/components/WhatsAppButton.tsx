'use client';

import { usePathname } from 'next/navigation';
import { MessageCircle } from 'lucide-react';

const WHATSAPP_NUMBER = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '919876543210').replace(/\D/g, '');
const DEFAULT_MSG = "Hello Raj's Cafe! I'd like to inquire about menu / table booking.";
const HIDDEN_PATHS = ['/cart', '/checkout', '/login', '/signup'];

export default function WhatsAppButton() {
  const pathname = usePathname();
  if (pathname && HIDDEN_PATHS.some((p) => pathname.startsWith(p))) {
    return null;
  }

  const href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(DEFAULT_MSG)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with Raj's Cafe on WhatsApp"
      title="Chat on WhatsApp"
      style={{
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        zIndex: 90,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '11px 15px',
        borderRadius: '999px',
        background: '#25D366',
        color: '#ffffff',
        fontFamily: 'var(--font-ui, sans-serif)',
        fontSize: '0.84rem',
        fontWeight: 700,
        boxShadow: '0 8px 24px rgba(37, 211, 102, 0.35)',
        textDecoration: 'none',
        transition: 'transform 0.2s ease, box-shadow 0.2s ease',
      }}
    >
      <MessageCircle size={19} strokeWidth={2.2} />
      <span>WhatsApp</span>
    </a>
  );
}
