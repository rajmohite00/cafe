export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export function getStoredAdminToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('admin_token');
}

export function setStoredAdminToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) {
    localStorage.setItem('admin_token', token);
  } else {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
  }
}

export async function apiCall<T = any>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
  onUnauthorized?: () => void
): Promise<{ success: boolean; data: T; message?: string }> {
  const authToken = token ?? getStoredAdminToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
    cache: 'no-store',
  });

  if (response.status === 401 || response.status === 403) {
    if (onUnauthorized && response.status === 401) {
      onUnauthorized();
    }
  }

  let body: any = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const msg = body?.message || response.statusText || `HTTP ${response.status}`;
    throw new Error(msg);
  }

  if (!body || !body.success) {
    throw new Error(body?.message || 'Request failed');
  }

  return body;
}

export function stripInternalFields<T extends Record<string, any>>(obj: T): Partial<T> {
  const copy: Record<string, any> = { ...obj };
  delete copy._id;
  delete copy.id;
  delete copy.__v;
  delete copy.createdAt;
  delete copy.updatedAt;
  return copy as Partial<T>;
}

export function normalizeIndianPhone(raw: string): { valid: boolean; phone: string; error: string } {
  let digits = raw.replace(/[\s\-().+]/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^\d{10}$/.test(digits)) {
    return { valid: false, phone: digits, error: 'Phone number must be exactly 10 digits.' };
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return { valid: false, phone: digits, error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).' };
  }
  if (/^(\d)\1{9}$/.test(digits)) {
    return { valid: false, phone: digits, error: 'Repeated digits are not allowed.' };
  }
  return { valid: true, phone: digits, error: '' };
}
