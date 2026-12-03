import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';
import { CartProvider } from '@/context/CartContext';
import { AuthProvider } from '@/context/AuthContext';
import ScrollToTop from '@/components/ScrollToTop';
import RevealObserver from '@/components/RevealObserver';
import ActivityTracker from '@/components/ActivityTracker';
import DesignSync from '@/components/DesignSync';
import WhatsAppButton from '@/components/WhatsAppButton';
import ErrorBoundary from '@/components/ErrorBoundary';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://rajs-cafe.vercel.app').replace(/\/$/, '');

async function fetchSeoSettings() {
  try {
    if (!API_URL) return null;
    const res = await fetch(`${API_URL}/api/data/settings/seo`, {
      next: { revalidate: 300 },
    });
    const data = await res.json();
    if (data.success && data.data?.value) return data.data.value;
  } catch {
    // fall through to default metadata
  }
  return null;
}

export async function generateMetadata(): Promise<Metadata> {
  const seo = await fetchSeoSettings();
  const title = seo?.title || "Raj's Cafe — The Perfect Blend of Aroma & Ambiance";
  const description =
    seo?.description ||
    "Experience artisan coffee, gourmet Indian food, and warm hospitality at Raj's Cafe, New Delhi. Award-winning café since 2010.";
  const keywords =
    seo?.keywords ||
    "Raj's Cafe, artisan coffee, café New Delhi, specialty coffee, gourmet breakfast, Indian cafe";

  // Use lightweight <150KB JPEG for reliable WhatsApp & social link previews
  const rawOg = seo?.ogImage && seo.ogImage !== '/hero-dish.png' ? seo.ogImage : '/og-preview.jpg';
  const ogImageUrl = rawOg.startsWith('http') ? rawOg : `${SITE_URL}${rawOg.startsWith('/') ? '' : '/'}${rawOg}`;
  const verification = seo?.verification || process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION || '';

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    keywords,
    alternates: { canonical: '/' },
    openGraph: {
      title,
      description,
      url: SITE_URL,
      siteName: "Raj's Cafe",
      locale: 'en_IN',
      type: 'website',
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: "Raj's Cafe — Artisan Coffee & Gourmet Dining",
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImageUrl],
    },
    other: verification ? { 'google-site-verification': verification } : {},
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const seo = await fetchSeoSettings();
  const gaId = (seo?.gaId || process.env.NEXT_PUBLIC_GA_ID || '').trim();
  const isValidGaId = /^(G|UA|AW|DC)-[A-Z0-9-]+$/i.test(gaId);

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {isValidGaId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${gaId}');`}
            </Script>
          </>
        )}
        <ErrorBoundary>
          <AuthProvider>
            <CartProvider>
              <ScrollToTop />
              {children}
              <WhatsAppButton />
              <RevealObserver />
              <ActivityTracker />
              <DesignSync />
            </CartProvider>
          </AuthProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
