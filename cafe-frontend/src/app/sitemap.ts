import type { MetadataRoute } from 'next';
import { menuItems } from '@/data/menuData';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://rajs-cafe.vercel.app').replace(/\/$/, '');

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const staticRoutes = [
    '',
    '/menu',
    '/blog',
    '/brew-guide',
    '/faq',
    '/gift',
    '/loyalty',
    '/quiz',
    '/testimonials',
  ].map((route) => ({
    url: `${SITE_URL}${route}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: route === '' ? 1.0 : 0.8,
  }));

  const menuRoutes = menuItems
    .filter((item) => item.isAvailable !== false)
    .map((item) => ({
      url: `${SITE_URL}/menu/${item.slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }));

  return [...staticRoutes, ...menuRoutes];
}
