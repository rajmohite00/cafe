'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  LayoutDashboard, UtensilsCrossed, CalendarCheck, MessageSquare,
  Clock, Settings, Image as ImageIcon, Palette, FileText,
  TrendingUp, Plus, Trash2, Edit, Eye, EyeOff, Check, X,
  ChevronRight, LogOut, Bell, ShoppingCart, Save, Users,
  RefreshCw, ShieldCheck, MapPin, Phone, Mail, Lock
} from 'lucide-react';
import AdminLogin, { AdminUser } from '@/components/AdminLogin';
import {
  API_URL,
  SITE_URL,
  apiCall,
  getStoredAdminToken,
  setStoredAdminToken,
  stripInternalFields,
  normalizeIndianPhone,
} from '@/lib/adminApi';
import styles from './page.module.css';

// ── Types ──────────────────────────────────────────────────────────────────
type Tab =
  | 'dashboard'
  | 'orders'
  | 'menu'
  | 'reservations'
  | 'contacts'
  | 'users'
  | 'hours'
  | 'blog'
  | 'design'
  | 'seo'
  | 'security';

type MenuItem = {
  id: string;
  name: string;
  category: string;
  price: number;
  tag: string;
  emoji: string;
  visible: boolean;
};

type Reservation = {
  id: string;
  name: string;
  date: string;
  time: string;
  guests: number;
  email: string;
  phone: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  occasion?: string;
  requests?: string;
};

type Contact = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'unread' | 'read';
  createdAt: string;
};

type BlogPost = {
  id: string;
  title: string;
  excerpt: string;
  status: 'draft' | 'published';
  date: string;
};

type Order = {
  _id: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  address?: string;
  streetAddress?: string;
  landmark?: string;
  city?: string;
  state?: string;
  pincode?: string;
  pincodeVerified?: boolean;
  paymentMethod?: string;
  items: { name: string; quantity: number; price: number }[];
  totalAmount: number;
  status: string;
  adminMessage?: string;
  createdAt: string;
};

type Activity = {
  _id: string;
  type: string;
  description: string;
  timestamp?: string;
  createdAt?: string;
  ipAddress: string;
};

type CustomerUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  orderCount?: number;
  totalSpent?: number;
  createdAt?: string;
  lastLoginAt?: string | null;
};

type Subscriber = {
  _id: string;
  id?: string;
  email: string;
  createdAt?: string;
};

type HourEntry = { day: string; open: string; close: string; closed: boolean };
type SeoSettings = {
  title: string;
  description: string;
  keywords: string;
  ogImage: string;
  gaId: string;
  verification: string;
};

const DEFAULT_HOURS: HourEntry[] = [
  { day: 'Monday – Friday', open: '08:00', close: '22:00', closed: false },
  { day: 'Saturday', open: '07:00', close: '23:00', closed: false },
  { day: 'Sunday', open: '07:00', close: '23:00', closed: false },
  { day: 'Public Holidays', open: '08:00', close: '20:00', closed: false },
];

const DEFAULT_SEO: SeoSettings = {
  title: "Raj's Cafe — Luxury Dining Experience",
  description: "Experience the finest cafe dining at Raj's Cafe. Artisanal coffee, gourmet cuisine, and an unforgettable atmosphere. Book your table today.",
  keywords: "Raj's Cafe, luxury cafe, fine dining, artisan coffee, gourmet food",
  ogImage: '/og-preview.jpg',
  gaId: '',
  verification: '',
};

// Top-level NoteInput component so typing never loses focus on parent re-renders
function NoteInput({ initialNote, onSend }: { initialNote: string; onSend: (note: string) => Promise<void> }) {
  const [note, setNote] = useState(initialNote);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setNote(initialNote);
  }, [initialNote]);

  const handleSend = async () => {
    if (!note.trim()) return;
    setSending(true);
    try {
      await onSend(note.trim());
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.2rem' }}>
      <input
        className={styles.editInput}
        style={{ fontSize: '0.72rem', padding: '0.35rem 0.55rem', flex: 1, minWidth: 130 }}
        placeholder="Note to customer…"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button
        type="button"
        className={styles.btnConfirm}
        style={{ fontSize: '0.72rem', padding: '0.35rem 0.6rem', whiteSpace: 'nowrap' }}
        onClick={handleSend}
        disabled={!note.trim() || sending}
      >
        {sending ? '…' : 'Send'}
      </button>
    </div>
  );
}

function formatDateTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminPage() {
  // ── Auth State ──
  const [token, setToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  // ── UI State ──
  const [tab, setTab] = useState<Tab>('dashboard');
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [sseConnected, setSseConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [newResModal, setNewResModal] = useState(false);

  // ── Domain Data ──
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [customers, setCustomers] = useState<CustomerUser[]>([]);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [hours, setHours] = useState<HourEntry[]>(DEFAULT_HOURS);
  const [seo, setSeo] = useState<SeoSettings>(DEFAULT_SEO);
  const [designColor, setDesignColor] = useState('#C9A84C');

  // ── Filter & Editor States ──
  const [orderFilter, setOrderFilter] = useState<string>('All');
  const [orderSearch, setOrderSearch] = useState('');
  const [editItem, setEditItem] = useState<MenuItem | null>(null);
  const [editPost, setEditPost] = useState<BlogPost | null>(null);
  const [uploadedPreview, setUploadedPreview] = useState<{ name: string; dataUrl: string } | null>(null);

  // ── New Reservation Modal State ──
  const [resForm, setResForm] = useState({
    name: '',
    email: '',
    phone: '',
    date: new Date().toISOString().split('T')[0],
    time: '19:00',
    guests: '2',
    occasion: '',
    status: 'confirmed' as 'pending' | 'confirmed',
  });
  const [resError, setResError] = useState('');

  // ── Security / Password State ──
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3500);
  }, []);

  const handleLogout = useCallback(() => {
    setStoredAdminToken(null);
    setToken(null);
    setAdminUser(null);
    setOrders([]);
    setReservations([]);
    setContacts([]);
    setActivities([]);
    setCustomers([]);
    setSubscribers([]);
    setSseConnected(false);
  }, []);

  // ── Verify stored admin token on mount ──
  useEffect(() => {
    const verifySession = async () => {
      const stored = getStoredAdminToken();
      if (!stored) {
        setAuthChecking(false);
        return;
      }
      try {
        const res = await fetch(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${stored}` },
          cache: 'no-store',
        });
        const data = await res.json();
        if (res.ok && data.success && data.user?.role === 'admin') {
          setToken(stored);
          setAdminUser(data.user);
        } else {
          setStoredAdminToken(null);
        }
      } catch {
        // Keep token only if network fails temporarily, or let user re-login if invalid
        setStoredAdminToken(null);
      } finally {
        setAuthChecking(false);
      }
    };
    verifySession();
  }, []);

  // ── Fetch ALL real-time data from backend ──
  const fetchAllRealtimeData = useCallback(async (isInitial = false) => {
    if (!token) return;
    if (isInitial) setLoadingData(true);
    else setSyncing(true);

    try {
      const [
        ordersRes,
        activitiesRes,
        menuRes,
        resRes,
        contactsRes,
        postsRes,
        usersRes,
        subsRes,
      ] = await Promise.all([
        apiCall<Order[]>(`${API_URL}/api/orders`, {}, token, handleLogout),
        apiCall<Activity[]>(`${API_URL}/api/activities`, {}, token, handleLogout),
        apiCall<any[]>(`${API_URL}/api/data/menu`, {}, token, handleLogout),
        apiCall<any[]>(`${API_URL}/api/data/reservations`, {}, token, handleLogout),
        apiCall<any[]>(`${API_URL}/api/data/contacts`, {}, token, handleLogout),
        apiCall<any[]>(`${API_URL}/api/data/posts`, {}, token, handleLogout),
        apiCall<CustomerUser[]>(`${API_URL}/api/auth/users`, {}, token, handleLogout),
        apiCall<Subscriber[]>(`${API_URL}/api/data/subscribers`, {}, token, handleLogout),
      ]);

      setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : []);
      setActivities(Array.isArray(activitiesRes.data) ? activitiesRes.data : []);
      setMenuItems((menuRes.data || []).map((d) => ({ ...d, id: d._id || d.id })));
      setReservations((resRes.data || []).map((d) => ({ ...d, id: d._id || d.id })));
      setContacts((contactsRes.data || []).map((d) => ({ ...d, id: d._id || d.id })));
      setPosts((postsRes.data || []).map((d) => ({ ...d, id: d._id || d.id })));
      setCustomers(Array.isArray(usersRes.data) ? usersRes.data : []);
      setSubscribers(Array.isArray(subsRes.data) ? subsRes.data : []);
      setLastSyncedAt(new Date());
      setConnectionError('');
    } catch (err: any) {
      setConnectionError(err.message || 'Unable to sync with backend server.');
    } finally {
      setLoadingData(false);
      setSyncing(false);
    }
  }, [token, handleLogout]);

  const fetchSettings = useCallback(async () => {
    if (!token) return;
    try {
      const [hd, sd, dd] = await Promise.all([
        apiCall<any>(`${API_URL}/api/data/settings/hours`, {}, token),
        apiCall<any>(`${API_URL}/api/data/settings/seo`, {}, token),
        apiCall<any>(`${API_URL}/api/data/settings/design`, {}, token),
      ]);
      if (Array.isArray(hd.data?.value)) setHours(hd.data.value);
      if (sd.data?.value) setSeo({ ...DEFAULT_SEO, ...sd.data.value });
      if (dd.data?.value?.color) {
        setDesignColor(dd.data.value.color);
        document.documentElement.style.setProperty('--gold', dd.data.value.color);
      }
    } catch {
      // ignore settings error
    }
  }, [token]);

  // ── Real-Time SSE + Smart Polling + Focus Refresh ──
  useEffect(() => {
    if (!token) return;

    fetchAllRealtimeData(true);
    fetchSettings();

    // Polling fallback (works everywhere including serverless)
    const pollId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchAllRealtimeData(false);
      }
    }, 8000);

    const onFocus = () => fetchAllRealtimeData(false);
    window.addEventListener('focus', onFocus);

    // Real-time Server-Sent Events stream
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(`${API_URL}/api/events?token=${encodeURIComponent(token)}`);
      eventSource.addEventListener('connected', () => setSseConnected(true));
      eventSource.addEventListener('update', () => {
        fetchAllRealtimeData(false);
      });
      eventSource.onerror = () => {
        setSseConnected(false);
      };
    } catch {
      setSseConnected(false);
    }

    return () => {
      clearInterval(pollId);
      window.removeEventListener('focus', onFocus);
      if (eventSource) eventSource.close();
    };
  }, [token, fetchAllRealtimeData, fetchSettings]);

  // ── Show Login Gate if unauthenticated ──
  if (authChecking) {
    return (
      <div className={styles.authWrap}>
        <div style={{ textAlign: 'center', color: 'var(--muted)' }}>
          <div
            style={{
              width: 44,
              height: 44,
              border: '3px solid var(--border)',
              borderTop: '3px solid var(--gold)',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
              margin: '0 auto 1rem',
            }}
          />
          <p>Verifying admin session…</p>
        </div>
      </div>
    );
  }

  if (!token || !adminUser) {
    return (
      <AdminLogin
        onSuccess={(newToken, user) => {
          setStoredAdminToken(newToken);
          setToken(newToken);
          setAdminUser(user);
          showToast(`✓ Welcome back, ${user.name}`);
        }}
      />
    );
  }

  // ── Computed Metrics ──
  const today = new Date().toDateString();
  const completedOrders = orders.filter((o) => o.status === 'Completed');
  const pendingOrders = orders.filter((o) => o.status === 'Pending');
  const activeOrders = orders.filter((o) => ['Pending', 'Preparing', 'Ready'].includes(o.status));
  const totalIncome = orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
  const todayIncome = orders
    .filter((o) => o.status !== 'Cancelled' && new Date(o.createdAt).toDateString() === today)
    .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

  const pendingResCount = reservations.filter((r) => r.status === 'pending').length;
  const unreadContactsCount = contacts.filter((c) => c.status === 'unread').length;
  const totalNotifications = pendingOrders.length + pendingResCount + unreadContactsCount;

  // ── CRUD Actions ──
  const updateOrderStatus = async (id: string, newStatus: string) => {
    let adminMessage: string | undefined;
    if (newStatus === 'Cancelled') {
      const input = prompt('Reason for cancellation (optional):');
      if (input === null) return;
      adminMessage = input;
    }
    try {
      const payload: Record<string, any> = { status: newStatus };
      if (adminMessage !== undefined) payload.adminMessage = adminMessage;
      const res = await apiCall<Order>(
        `${API_URL}/api/orders/${id}`,
        { method: 'PUT', body: JSON.stringify(payload) },
        token,
        handleLogout
      );
      setOrders((prev) => prev.map((o) => (o._id === id ? res.data : o)));
      showToast(`✓ Order updated to ${newStatus}`);
    } catch (err: any) {
      showToast(`✗ Failed to update order: ${err.message}`);
    }
  };

  const sendOrderNote = async (order: Order, note: string) => {
    try {
      const res = await apiCall<Order>(
        `${API_URL}/api/orders/${order._id}`,
        { method: 'PUT', body: JSON.stringify({ status: order.status, adminMessage: note }) },
        token,
        handleLogout
      );
      setOrders((prev) => prev.map((o) => (o._id === order._id ? res.data : o)));
      showToast('✓ Note sent to customer');
    } catch (err: any) {
      showToast(`✗ Failed to send note: ${err.message}`);
    }
  };

  const updateResStatus = async (id: string, status: Reservation['status']) => {
    try {
      await apiCall(
        `${API_URL}/api/data/reservations/${id}`,
        { method: 'PUT', body: JSON.stringify({ status }) },
        token,
        handleLogout
      );
      setReservations((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
      showToast(`✓ Reservation ${status}`);
    } catch (err: any) {
      showToast(`✗ Failed: ${err.message}`);
    }
  };

  const deleteReservation = async (id: string) => {
    if (!confirm('Delete this reservation?')) return;
    try {
      await apiCall(`${API_URL}/api/data/reservations/${id}`, { method: 'DELETE' }, token, handleLogout);
      setReservations((rs) => rs.filter((r) => r.id !== id));
      showToast('🗑 Reservation deleted');
    } catch (err: any) {
      showToast(`✗ Failed: ${err.message}`);
    }
  };

  const createAdminReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setResError('');
    if (resForm.name.trim().length < 2) {
      setResError('Guest name must be at least 2 characters.');
      return;
    }
    const phoneCheck = normalizeIndianPhone(resForm.phone);
    if (!phoneCheck.valid) {
      setResError(phoneCheck.error);
      return;
    }
    try {
      const res = await apiCall<any>(
        `${API_URL}/api/data/reservations`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...resForm,
            phone: phoneCheck.phone,
            guests: Number(resForm.guests),
          }),
        },
        token,
        handleLogout
      );
      const saved = { ...res.data, id: res.data._id || res.data.id };
      setReservations((prev) => [saved, ...prev]);
      setNewResModal(false);
      setResForm({
        name: '',
        email: '',
        phone: '',
        date: new Date().toISOString().split('T')[0],
        time: '19:00',
        guests: '2',
        occasion: '',
        status: 'confirmed',
      });
      showToast('✓ Reservation added');
    } catch (err: any) {
      setResError(err.message || 'Could not create reservation.');
    }
  };

  const markRead = async (id: string) => {
    try {
      await apiCall(
        `${API_URL}/api/data/contacts/${id}`,
        { method: 'PUT', body: JSON.stringify({ status: 'read' }) },
        token,
        handleLogout
      );
      setContacts((cs) => cs.map((c) => (c.id === id ? { ...c, status: 'read' } : c)));
      showToast('✓ Message marked as read');
    } catch (err: any) {
      showToast(`✗ Failed: ${err.message}`);
    }
  };

  const deleteContact = async (id: string) => {
    if (!confirm('Delete this contact submission?')) return;
    try {
      await apiCall(`${API_URL}/api/data/contacts/${id}`, { method: 'DELETE' }, token, handleLogout);
      setContacts((cs) => cs.filter((c) => c.id !== id));
      showToast('🗑 Message deleted');
    } catch (err: any) {
      showToast(`✗ Failed: ${err.message}`);
    }
  };

  const addMenuItem = async () => {
    try {
      const newItem = { name: 'New Dish', category: 'Signature', price: 99, tag: '', emoji: '🍽', visible: true };
      const data = await apiCall<any>(
        `${API_URL}/api/data/menu`,
        { method: 'POST', body: JSON.stringify(newItem) },
        token,
        handleLogout
      );
      const saved = { ...data.data, id: data.data._id };
      setMenuItems((ms) => [saved, ...ms]);
      setEditItem(saved);
      showToast('+ Dish created — edit details below');
    } catch (err: any) {
      showToast(`✗ Failed to create dish: ${err.message}`);
    }
  };

  const saveMenuItem = async () => {
    if (!editItem) return;
    if (!editItem.name.trim() || editItem.price < 0) {
      showToast('✗ Enter a valid dish name and price');
      return;
    }
    setSaving(true);
    try {
      const payload = stripInternalFields(editItem);
      const res = await apiCall<any>(
        `${API_URL}/api/data/menu/${editItem.id}`,
        { method: 'PUT', body: JSON.stringify(payload) },
        token,
        handleLogout
      );
      const updated = { ...res.data, id: res.data._id || editItem.id };
      setMenuItems((ms) => ms.map((m) => (m.id === editItem.id ? updated : m)));
      setEditItem(null);
      showToast('✓ Dish saved & live on website!');
    } catch (err: any) {
      showToast(`✗ Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleVisible = async (id: string) => {
    const item = menuItems.find((m) => m.id === id);
    if (!item) return;
    const newVis = !item.visible;
    try {
      await apiCall(
        `${API_URL}/api/data/menu/${id}`,
        { method: 'PUT', body: JSON.stringify({ visible: newVis }) },
        token,
        handleLogout
      );
      setMenuItems((ms) => ms.map((m) => (m.id === id ? { ...m, visible: newVis } : m)));
      showToast(newVis ? '✓ Dish visible on website' : '⊘ Dish marked unavailable');
    } catch (err: any) {
      showToast(`✗ Failed: ${err.message}`);
    }
  };

  const deleteMenuItem = async (id: string) => {
    if (!confirm('Delete this dish from the menu?')) return;
    try {
      await apiCall(`${API_URL}/api/data/menu/${id}`, { method: 'DELETE' }, token, handleLogout);
      setMenuItems((ms) => ms.filter((m) => m.id !== id));
      if (editItem?.id === id) setEditItem(null);
      showToast('🗑 Dish removed');
    } catch (err: any) {
      showToast(`✗ Failed: ${err.message}`);
    }
  };

  const saveHours = async () => {
    setSaving(true);
    try {
      await apiCall(
        `${API_URL}/api/data/settings/hours`,
        { method: 'PUT', body: JSON.stringify({ value: hours }) },
        token,
        handleLogout
      );
      showToast('✓ Opening hours saved & live!');
    } catch (err: any) {
      showToast(`✗ Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const saveSeo = async () => {
    setSaving(true);
    try {
      await apiCall(
        `${API_URL}/api/data/settings/seo`,
        { method: 'PUT', body: JSON.stringify({ value: seo }) },
        token,
        handleLogout
      );
      showToast('✓ SEO settings saved & live!');
    } catch (err: any) {
      showToast(`✗ Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const saveDesign = async () => {
    setSaving(true);
    try {
      await apiCall(
        `${API_URL}/api/data/settings/design`,
        { method: 'PUT', body: JSON.stringify({ value: { color: designColor } }) },
        token,
        handleLogout
      );
      document.documentElement.style.setProperty('--gold', designColor);
      showToast('✓ Design color saved & live on website!');
    } catch (err: any) {
      showToast(`✗ Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword.length < 6) {
      showToast('✗ New password must be at least 6 characters');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('✗ Passwords do not match');
      return;
    }
    setSaving(true);
    try {
      await apiCall(
        `${API_URL}/api/auth/change-password`,
        {
          method: 'PUT',
          body: JSON.stringify({
            currentPassword: pwForm.currentPassword,
            newPassword: pwForm.newPassword,
          }),
        },
        token,
        handleLogout
      );
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast('✓ Admin password updated successfully');
    } catch (err: any) {
      showToast(`✗ ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  // ── Nav items ──
  const navItems: { key: Tab; icon: React.ElementType; label: string; badge?: number }[] = [
    { key: 'dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { key: 'orders', icon: ShoppingCart, label: 'Orders', badge: activeOrders.length || undefined },
    { key: 'menu', icon: UtensilsCrossed, label: 'Menu' },
    { key: 'reservations', icon: CalendarCheck, label: 'Reservations', badge: pendingResCount || undefined },
    { key: 'contacts', icon: MessageSquare, label: 'Contacts', badge: unreadContactsCount || undefined },
    { key: 'users', icon: Users, label: 'Customers' },
    { key: 'hours', icon: Clock, label: 'Hours' },
    { key: 'blog', icon: FileText, label: 'Blog' },
    { key: 'design', icon: Palette, label: 'Design' },
    { key: 'seo', icon: Settings, label: 'SEO' },
    { key: 'security', icon: ShieldCheck, label: 'Security' },
  ];

  // ── Render Views (functions, NOT nested React components, so inputs keep focus) ──
  const renderDashboard = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Dashboard</h1>
          <p className={styles.pageSubtitle}>
            Signed in as <strong>{adminUser.name}</strong> · Real-time persistent cafe metrics
          </p>
        </div>
        <div className={styles.headerActions}>
          <span className={`${styles.livePill} ${!sseConnected ? styles.livePillOffline : ''}`}>
            <span className={styles.liveDot} />
            {sseConnected ? 'Live Stream' : 'Live Poll'}
            {lastSyncedAt ? ` · ${lastSyncedAt.toLocaleTimeString()}` : ''}
          </span>
          <button
            type="button"
            className={styles.notifBtn}
            onClick={() => fetchAllRealtimeData(false)}
            title="Sync Now"
          >
            <RefreshCw size={16} style={syncing ? { animation: 'spin 1s linear infinite' } : undefined} />
          </button>
          <div className={styles.notifWrap}>
            <button
              type="button"
              className={styles.notifBtn}
              onClick={() => setNotifOpen((v) => !v)}
              title="Notifications"
            >
              <Bell size={18} />
              {totalNotifications > 0 && <span className={styles.notifBadge}>{totalNotifications}</span>}
            </button>
            {notifOpen && (
              <div className={styles.notifDropdown}>
                <div style={{ fontWeight: 700, fontSize: '0.78rem', color: 'var(--gold)', marginBottom: '0.5rem' }}>
                  Pending Action ({totalNotifications})
                </div>
                {pendingOrders.length > 0 && (
                  <div className={styles.notifItem} onClick={() => { setTab('orders'); setNotifOpen(false); }}>
                    <div className={styles.guestName}>🛒 {pendingOrders.length} Pending COD Order(s)</div>
                    <div className={styles.guestEmail}>Click to review & accept</div>
                  </div>
                )}
                {pendingResCount > 0 && (
                  <div className={styles.notifItem} onClick={() => { setTab('reservations'); setNotifOpen(false); }}>
                    <div className={styles.guestName}>📅 {pendingResCount} Pending Reservation(s)</div>
                    <div className={styles.guestEmail}>Awaiting table confirmation</div>
                  </div>
                )}
                {unreadContactsCount > 0 && (
                  <div className={styles.notifItem} onClick={() => { setTab('contacts'); setNotifOpen(false); }}>
                    <div className={styles.guestName}>✉️ {unreadContactsCount} Unread Message(s)</div>
                    <div className={styles.guestEmail}>From website contact form</div>
                  </div>
                )}
                {totalNotifications === 0 && (
                  <p className={styles.guestEmail} style={{ padding: '0.5rem' }}>All caught up ✓</p>
                )}
              </div>
            )}
          </div>
          <button type="button" className={styles.quickCta} onClick={() => setNewResModal(true)}>
            + New Reservation
          </button>
        </div>
      </div>

      <div className={styles.statsGrid}>
        {[
          { label: 'Total Orders', val: orders.length, icon: ShoppingCart, trend: `${completedOrders.length} completed`, color: 'var(--gold)' },
          { label: 'Active Orders', val: activeOrders.length, icon: Bell, trend: pendingOrders.length > 0 ? `${pendingOrders.length} pending` : 'All clear ✓', color: pendingOrders.length > 0 ? '#E09B3D' : '#5ABF78' },
          { label: "Today's Income", val: `₹${todayIncome.toLocaleString('en-IN')}`, icon: TrendingUp, trend: 'Live COD', color: '#5ABF78' },
          { label: 'All-Time Income', val: `₹${totalIncome.toLocaleString('en-IN')}`, icon: TrendingUp, trend: `from ${orders.length} orders`, color: '#5B9CF6' },
          { label: 'Reservations', val: reservations.length, icon: CalendarCheck, trend: `${pendingResCount} pending`, color: 'var(--gold)' },
          { label: 'Customers', val: customers.length, icon: Users, trend: `${subscribers.length} subscribers`, color: '#a78bfa' },
        ].map(({ label, val, icon: Icon, trend, color }) => (
          <div key={label} className={styles.statCard}>
            <div className={styles.statTop}>
              <div className={styles.statIcon} style={{ color }}><Icon size={20} strokeWidth={1.5} /></div>
              <span className={styles.statTrend}>{trend}</span>
            </div>
            <div className={styles.statVal}>{val}</div>
            <div className={styles.statLabel}>{label}</div>
          </div>
        ))}
      </div>

      <h2 className={styles.sectionTitle}>Live Website Activity</h2>
      <div className={styles.tableWrap} style={{ marginBottom: '2rem' }}>
        <table className={styles.table}>
          <thead>
            <tr>
              {['Time', 'Type', 'Description', 'Visitor IP'].map((h) => <th key={h} className={styles.th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {activities.length > 0 ? activities.slice(0, 8).map((act) => (
              <tr key={act._id} className={styles.tr}>
                <td className={styles.td}>{formatDateTime(act.timestamp || act.createdAt)}</td>
                <td className={styles.td}>
                  <span className={`${styles.statusBadge} ${styles.status_pending}`} style={{ textTransform: 'capitalize' }}>
                    {act.type}
                  </span>
                </td>
                <td className={styles.td}>{act.description}</td>
                <td className={styles.td}><span className={styles.guestEmail}>{act.ipAddress}</span></td>
              </tr>
            )) : (
              <tr><td colSpan={4} className={styles.td} style={{ textAlign: 'center' }}>No activity recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <h2 className={styles.sectionTitle}>Recent Reservations</h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>{['Guest', 'Phone', 'Date & Time', 'Guests', 'Status', 'Actions'].map((h) => <th key={h} className={styles.th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {reservations.slice(0, 5).map((r) => (
              <tr key={r.id} className={styles.tr}>
                <td className={styles.td}>
                  <div className={styles.guestName}>{r.name}</div>
                  <div className={styles.guestEmail}>{r.email}</div>
                </td>
                <td className={styles.td}>{r.phone || '—'}</td>
                <td className={styles.td}>{r.date} · {r.time}</td>
                <td className={styles.td}>{r.guests}</td>
                <td className={styles.td}>
                  <span className={`${styles.statusBadge} ${styles['status_' + r.status]}`}>{r.status}</span>
                </td>
                <td className={styles.td}>
                  {r.status === 'pending' && (
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button type="button" className={styles.btnConfirm} onClick={() => updateResStatus(r.id, 'confirmed')}><Check size={13} /> Confirm</button>
                      <button type="button" className={styles.btnCancel} onClick={() => updateResStatus(r.id, 'cancelled')}><X size={13} /></button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {reservations.length === 0 && (
              <tr><td colSpan={6} className={styles.td} style={{ textAlign: 'center' }}>No reservations yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderOrders = () => {
    const filteredOrders = orders.filter((o) => {
      if (orderFilter !== 'All' && o.status !== orderFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        return (
          o.customerName?.toLowerCase().includes(q) ||
          o.customerPhone?.toLowerCase().includes(q) ||
          o.customerEmail?.toLowerCase().includes(q) ||
          o.pincode?.toLowerCase().includes(q) ||
          o.address?.toLowerCase().includes(q) ||
          o._id?.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return (
      <div className={styles.content}>
        <div className={styles.pageHeader}>
          <div>
            <h1 className={styles.pageTitle}>Orders (Real-Time)</h1>
            <p className={styles.pageSubtitle}>
              {pendingOrders.length} pending · {activeOrders.length} active · {orders.length} total
            </p>
          </div>
          <button type="button" className={styles.ghostBtn} onClick={() => fetchAllRealtimeData(false)}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.filterPills}>
            {['All', 'Pending', 'Preparing', 'Ready', 'Completed', 'Cancelled'].map((status) => (
              <button
                key={status}
                type="button"
                className={`${styles.filterPill} ${orderFilter === status ? styles.filterPillActive : ''}`}
                onClick={() => setOrderFilter(status)}
              >
                {status}
              </button>
            ))}
          </div>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search name, phone, PIN, order ID…"
            value={orderSearch}
            onChange={(e) => setOrderSearch(e.target.value)}
          />
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {['Order & Customer', 'Delivery Address & PIN', 'Items', 'Amount & Payment', 'Status', 'Actions'].map((h) => (
                  <th key={h} className={styles.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((o) => (
                <tr key={o._id} className={styles.tr}>
                  <td className={styles.td}>
                    <div className={styles.guestName}>
                      #{o._id.slice(-6).toUpperCase()} · {o.customerName || 'Guest'}
                    </div>
                    {o.customerPhone && (
                      <div className={styles.guestEmail}>
                        <Phone size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> {o.customerPhone}
                      </div>
                    )}
                    {o.customerEmail && (
                      <div className={styles.guestEmail}>
                        <Mail size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> {o.customerEmail}
                      </div>
                    )}
                    <div className={styles.guestEmail}>{formatDateTime(o.createdAt)}</div>
                  </td>

                  <td className={styles.td}>
                    <div className={styles.addressBlock}>
                      <MapPin size={11} style={{ display: 'inline', verticalAlign: 'middle', color: 'var(--gold)' }} />{' '}
                      {o.address || 'No address'}
                    </div>
                    {o.pincode && (
                      <div className={styles.guestEmail} style={{ marginTop: 4 }}>
                        PIN: <strong style={{ color: 'var(--cream)' }}>{o.pincode}</strong>
                        {o.pincodeVerified && (
                          <span style={{ color: 'var(--green)', marginLeft: 6 }}>✓ Verified</span>
                        )}
                      </div>
                    )}
                  </td>

                  <td className={styles.td}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--cream)', maxWidth: 220 }}>
                      {(o.items || []).map((i, idx) => (
                        <div key={idx}>
                          {i.name} ×{i.quantity} <span className={styles.guestEmail}>(₹{i.price * i.quantity})</span>
                        </div>
                      ))}
                    </div>
                  </td>

                  <td className={styles.td}>
                    <div style={{ fontWeight: 700, color: 'var(--cream)', fontSize: '0.95rem' }}>
                      ₹{Number(o.totalAmount || 0).toLocaleString('en-IN')}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <span className={styles.codBadge}>
                        💵 {o.paymentMethod === 'cod' ? 'Cash on Delivery' : (o.paymentMethod || 'COD').toUpperCase()}
                      </span>
                    </div>
                  </td>

                  <td className={styles.td}>
                    <span className={`${styles.statusBadge} ${styles['status_' + o.status] || styles.status_pending}`}>
                      {o.status}
                    </span>
                  </td>

                  <td className={styles.td}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      {o.status === 'Pending' && (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <button type="button" className={styles.btnConfirm} onClick={() => updateOrderStatus(o._id, 'Preparing')}>
                            <Check size={13} /> Accept
                          </button>
                          <button type="button" className={styles.btnCancel} onClick={() => updateOrderStatus(o._id, 'Cancelled')}>
                            <X size={13} /> Cancel
                          </button>
                        </div>
                      )}
                      {o.status === 'Preparing' && (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <button type="button" className={styles.btnConfirm} onClick={() => updateOrderStatus(o._id, 'Ready')}>
                            🔔 Ready
                          </button>
                          <button type="button" className={styles.btnConfirm} onClick={() => updateOrderStatus(o._id, 'Completed')}>
                            <Check size={13} /> Complete
                          </button>
                          <button type="button" className={styles.btnCancel} onClick={() => updateOrderStatus(o._id, 'Cancelled')}>
                            <X size={13} />
                          </button>
                        </div>
                      )}
                      {o.status === 'Ready' && (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <button type="button" className={styles.btnConfirm} onClick={() => updateOrderStatus(o._id, 'Completed')}>
                            <Check size={13} /> Complete
                          </button>
                          <button type="button" className={styles.btnCancel} onClick={() => updateOrderStatus(o._id, 'Cancelled')}>
                            <X size={13} />
                          </button>
                        </div>
                      )}
                      {['Pending', 'Preparing', 'Ready'].includes(o.status) && (
                        <NoteInput
                          initialNote={o.adminMessage || ''}
                          onSend={(note) => sendOrderNote(o, note)}
                        />
                      )}
                      {o.adminMessage && <span className={styles.guestEmail} style={{ fontStyle: 'italic' }}>📝 {o.adminMessage}</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>
                    No matching orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderMenu = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Menu Manager</h1>
          <p className={styles.pageSubtitle}>
            {menuItems.length} items · {menuItems.filter((m) => m.visible).length} visible on site
          </p>
        </div>
        <button type="button" className={styles.primaryBtn} onClick={addMenuItem}>
          <Plus size={16} /> Add Dish
        </button>
      </div>

      {editItem && (
        <div className={styles.editCard}>
          <h3 className={styles.editTitle}>✏ Edit: {editItem.name}</h3>
          <div className={styles.editGrid}>
            {([
              { label: 'Dish Name', key: 'name', type: 'text' },
              { label: 'Emoji', key: 'emoji', type: 'text' },
              { label: 'Price (₹)', key: 'price', type: 'number' },
              { label: 'Category', key: 'category', type: 'text' },
              { label: 'Tag / Badge', key: 'tag', type: 'text' },
            ] as { label: string; key: keyof MenuItem; type: string }[]).map(({ label, key, type }) => (
              <div key={key} className={styles.editField}>
                <label className={styles.editLabel}>{label}</label>
                <input
                  className={styles.editInput}
                  type={type}
                  value={editItem[key] as string | number}
                  onChange={(e) =>
                    setEditItem({
                      ...editItem,
                      [key]: type === 'number' ? Number(e.target.value) : e.target.value,
                    })
                  }
                />
              </div>
            ))}
            <div className={styles.editField}>
              <label className={styles.editLabel}>Availability</label>
              <label className={styles.toggleWrap}>
                <input
                  type="checkbox"
                  checked={editItem.visible}
                  onChange={() => setEditItem({ ...editItem, visible: !editItem.visible })}
                />
                <span className={styles.toggle} />
                <span className={styles.toggleLabel}>
                  {editItem.visible ? '✓ Visible on menu' : '⊘ Hidden / Unavailable'}
                </span>
              </label>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            <button type="button" className={styles.primaryBtn} onClick={saveMenuItem} disabled={saving}>
              <Save size={14} /> {saving ? 'Saving…' : 'Save Changes'}
            </button>
            <button type="button" className={styles.ghostBtn} onClick={() => setEditItem(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div className={styles.menuGrid}>
        {menuItems.map((item) => (
          <div key={item.id} className={`${styles.menuCard} ${!item.visible ? styles.menuCardHidden : ''}`}>
            <div className={styles.menuCardEmoji}>{item.emoji || '🍽'}</div>
            <div className={styles.menuCardBody}>
              <div className={styles.menuCardName}>{item.name}</div>
              <div className={styles.menuCardMeta}>{item.category} · ₹{item.price}</div>
              {item.tag && <span className={styles.menuCardTag}>{item.tag}</span>}
              {!item.visible && <span className={styles.unavailableBadge}>⊘ Unavailable</span>}
            </div>
            <div className={styles.menuCardActions}>
              <button type="button" className={styles.iconBtn} onClick={() => setEditItem(item)} title="Edit"><Edit size={14} /></button>
              <button type="button" className={styles.iconBtn} onClick={() => toggleVisible(item.id)} title={item.visible ? 'Hide' : 'Show'}>
                {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
              <button type="button" className={`${styles.iconBtn} ${styles.iconBtnDanger}`} onClick={() => deleteMenuItem(item.id)} title="Delete"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {menuItems.length === 0 && (
          <p className={styles.pageSubtitle} style={{ gridColumn: '1/-1', textAlign: 'center', padding: '3rem' }}>
            No menu items yet. Click &ldquo;Add Dish&rdquo; to create your first item.
          </p>
        )}
      </div>
    </div>
  );

  const renderReservations = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Reservations</h1>
          <p className={styles.pageSubtitle}>{pendingResCount} pending confirmations</p>
        </div>
        <button type="button" className={styles.primaryBtn} onClick={() => setNewResModal(true)}>
          <Plus size={16} /> Add Reservation
        </button>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>{['Guest', 'Contact', 'Date & Time', 'Guests', 'Occasion / Requests', 'Status', 'Actions'].map((h) => <th key={h} className={styles.th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {reservations.map((r) => (
              <tr key={r.id} className={styles.tr}>
                <td className={styles.td}><div className={styles.guestName}>{r.name}</div></td>
                <td className={styles.td}>
                  <div className={styles.guestEmail}>{r.email}</div>
                  <div className={styles.guestEmail}>{r.phone}</div>
                </td>
                <td className={styles.td}>{r.date} · {r.time}</td>
                <td className={styles.td}>{r.guests}</td>
                <td className={styles.td}>
                  <div>{r.occasion || '—'}</div>
                  {r.requests && <div className={styles.guestEmail}>{r.requests}</div>}
                </td>
                <td className={styles.td}><span className={`${styles.statusBadge} ${styles['status_' + r.status]}`}>{r.status}</span></td>
                <td className={styles.td}>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    {r.status === 'pending' && (
                      <>
                        <button type="button" className={styles.btnConfirm} onClick={() => updateResStatus(r.id, 'confirmed')}><Check size={13} /> Confirm</button>
                        <button type="button" className={styles.btnCancel} onClick={() => updateResStatus(r.id, 'cancelled')}><X size={13} /></button>
                      </>
                    )}
                    <button type="button" className={`${styles.iconBtn} ${styles.iconBtnDanger}`} onClick={() => deleteReservation(r.id)} title="Delete">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {reservations.length === 0 && (
              <tr><td colSpan={7} className={styles.td} style={{ textAlign: 'center' }}>No reservations yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderContacts = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Contact Submissions</h1>
          <p className={styles.pageSubtitle}>{unreadContactsCount} unread · {contacts.length} total</p>
        </div>
      </div>
      <div className={styles.contactList}>
        {contacts.map((c) => (
          <div key={c.id} className={`${styles.contactCard} ${c.status === 'unread' ? styles.contactUnread : ''}`}>
            <div className={styles.contactTop}>
              <div>
                <span className={styles.guestName}>{c.name}</span>
                <span className={styles.guestEmail}> · {c.email} · {formatDateTime(c.createdAt)}</span>
              </div>
              {c.status === 'unread' && <span className={styles.unreadDot} />}
            </div>
            <div className={styles.contactSubject}>{c.subject}</div>
            <p className={styles.contactMsg}>{c.message}</p>
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
              <a href={`mailto:${c.email}?subject=Re: ${encodeURIComponent(c.subject || "Raj's Cafe")}`} className={styles.primaryBtn} style={{ padding: '0.5rem 1rem', fontSize: '0.78rem' }}>
                Reply via Email
              </a>
              {c.status === 'unread' && (
                <button type="button" className={styles.ghostBtn} style={{ padding: '0.5rem 1rem', fontSize: '0.78rem' }} onClick={() => markRead(c.id)}>
                  Mark as Read
                </button>
              )}
              <button type="button" className={styles.btnCancel} onClick={() => deleteContact(c.id)}>
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>
        ))}
        {contacts.length === 0 && (
          <p className={styles.pageSubtitle} style={{ textAlign: 'center', padding: '2rem' }}>No contact messages yet.</p>
        )}
      </div>
    </div>
  );

  const renderUsers = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Customers &amp; Subscribers</h1>
          <p className={styles.pageSubtitle}>
            {customers.length} registered accounts · {subscribers.length} newsletter subscribers
          </p>
        </div>
      </div>

      <h2 className={styles.sectionTitle}>Registered Accounts</h2>
      <div className={styles.tableWrap} style={{ marginBottom: '2rem' }}>
        <table className={styles.table}>
          <thead>
            <tr>
              {['Name & Email', 'Phone (10-digit)', 'Role', 'Orders', 'Total Spent', 'Joined / Last Login'].map((h) => (
                <th key={h} className={styles.th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {customers.map((u) => (
              <tr key={u.id} className={styles.tr}>
                <td className={styles.td}>
                  <div className={styles.guestName}>{u.name}</div>
                  <div className={styles.guestEmail}>{u.email}</div>
                </td>
                <td className={styles.td}>{u.phone}</td>
                <td className={styles.td}>
                  <span className={`${styles.statusBadge} ${u.role === 'admin' ? styles.status_confirmed : styles.status_pending}`}>
                    {u.role}
                  </span>
                </td>
                <td className={styles.td}>{u.orderCount ?? 0}</td>
                <td className={styles.td}>₹{Number(u.totalSpent ?? 0).toLocaleString('en-IN')}</td>
                <td className={styles.td}>
                  <div className={styles.guestEmail}>Joined: {formatDateTime(u.createdAt)}</div>
                  <div className={styles.guestEmail}>Last seen: {formatDateTime(u.lastLoginAt)}</div>
                </td>
              </tr>
            ))}
            {customers.length === 0 && (
              <tr><td colSpan={6} className={styles.td} style={{ textAlign: 'center' }}>No registered customers yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <h2 className={styles.sectionTitle}>Newsletter Subscribers</h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>{['Email', 'Subscribed At'].map((h) => <th key={h} className={styles.th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {subscribers.map((s) => (
              <tr key={s._id || s.id || s.email} className={styles.tr}>
                <td className={styles.td}><span className={styles.guestName}>{s.email}</span></td>
                <td className={styles.td}>{formatDateTime(s.createdAt)}</td>
              </tr>
            ))}
            {subscribers.length === 0 && (
              <tr><td colSpan={2} className={styles.td} style={{ textAlign: 'center' }}>No newsletter subscribers yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderHours = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Opening Hours</h1>
          <p className={styles.pageSubtitle}>Changes go live on your website immediately after saving</p>
        </div>
        <button type="button" className={styles.primaryBtn} onClick={saveHours} disabled={saving}>
          <Save size={15} /> {saving ? 'Saving…' : 'Save & Go Live'}
        </button>
      </div>
      <div className={styles.editCard}>
        {hours.map((h, i) => (
          <div key={h.day} className={styles.hourRow}>
            <span className={styles.hourDay}>{h.day}</span>
            <label className={styles.toggleWrap}>
              <input
                type="checkbox"
                checked={!h.closed}
                onChange={() => setHours((hs) => hs.map((x, j) => (j === i ? { ...x, closed: !x.closed } : x)))}
              />
              <span className={styles.toggle} />
              <span className={styles.toggleLabel}>{h.closed ? 'Closed' : 'Open'}</span>
            </label>
            {!h.closed && (
              <>
                <input
                  type="time"
                  className={styles.editInput}
                  style={{ width: '130px' }}
                  value={h.open}
                  onChange={(e) => setHours((hs) => hs.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))}
                />
                <span style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>to</span>
                <input
                  type="time"
                  className={styles.editInput}
                  style={{ width: '130px' }}
                  value={h.close}
                  onChange={(e) => setHours((hs) => hs.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))}
                />
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const renderBlog = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Blog &amp; Events</h1>
          <p className={styles.pageSubtitle}>
            {posts.filter((p) => p.status === 'published').length} published · {posts.filter((p) => p.status === 'draft').length} drafts
          </p>
        </div>
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={async () => {
            try {
              const np = { title: 'New Post', excerpt: '', status: 'draft', date: new Date().toISOString().split('T')[0] };
              const data = await apiCall<any>(
                `${API_URL}/api/data/posts`,
                { method: 'POST', body: JSON.stringify(np) },
                token,
                handleLogout
              );
              const saved = { ...data.data, id: data.data._id };
              setPosts((ps) => [saved, ...ps]);
              setEditPost(saved);
              showToast('+ New post created');
            } catch (err: any) {
              showToast(`✗ Failed: ${err.message}`);
            }
          }}
        >
          <Plus size={16} /> New Post
        </button>
      </div>

      {editPost && (
        <div className={styles.editCard}>
          <h3 className={styles.editTitle}>Edit Post</h3>
          <div className={styles.editGrid}>
            <div className={styles.editField} style={{ gridColumn: '1/-1' }}>
              <label className={styles.editLabel}>Title</label>
              <input className={styles.editInput} value={editPost.title} onChange={(e) => setEditPost({ ...editPost, title: e.target.value })} />
            </div>
            <div className={styles.editField} style={{ gridColumn: '1/-1' }}>
              <label className={styles.editLabel}>Excerpt / Content</label>
              <textarea
                className={styles.editInput}
                style={{ minHeight: '100px', resize: 'vertical' }}
                value={editPost.excerpt}
                onChange={(e) => setEditPost({ ...editPost, excerpt: e.target.value })}
              />
            </div>
            <div className={styles.editField}>
              <label className={styles.editLabel}>Status</label>
              <select
                className={styles.editInput}
                value={editPost.status}
                onChange={(e) => setEditPost({ ...editPost, status: e.target.value as 'draft' | 'published' })}
              >
                <option value="draft">Draft (hidden)</option>
                <option value="published">Published — Live on Website</option>
              </select>
            </div>
            <div className={styles.editField}>
              <label className={styles.editLabel}>Date</label>
              <input type="date" className={styles.editInput} value={editPost.date || ''} onChange={(e) => setEditPost({ ...editPost, date: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const payload = stripInternalFields(editPost);
                  await apiCall(
                    `${API_URL}/api/data/posts/${editPost.id}`,
                    { method: 'PUT', body: JSON.stringify(payload) },
                    token,
                    handleLogout
                  );
                  setPosts((ps) => ps.map((p) => (p.id === editPost.id ? editPost : p)));
                  setEditPost(null);
                  showToast('✓ Post saved!' + (editPost.status === 'published' ? ' Now live on website!' : ' (Draft)'));
                } catch (err: any) {
                  showToast(`✗ Save failed: ${err.message}`);
                } finally {
                  setSaving(false);
                }
              }}
            >
              <Save size={14} /> {saving ? 'Saving…' : 'Save Post'}
            </button>
            <button type="button" className={styles.ghostBtn} onClick={() => setEditPost(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div className={styles.blogList}>
        {posts.map((p) => (
          <div key={p.id} className={styles.blogItem}>
            <div className={styles.blogInfo}>
              <span className={`${styles.statusBadge} ${p.status === 'published' ? styles.status_confirmed : styles.status_pending}`}>{p.status}</span>
              <h3 className={styles.blogTitle}>{p.title}</h3>
              <p className={styles.blogExcerpt}>{p.excerpt}</p>
              <span className={styles.guestEmail}>{p.date}</span>
            </div>
            <div className={styles.menuCardActions}>
              <button type="button" className={styles.iconBtn} onClick={() => setEditPost(p)}><Edit size={14} /></button>
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                onClick={async () => {
                  if (!confirm('Delete this post?')) return;
                  try {
                    await apiCall(`${API_URL}/api/data/posts/${p.id}`, { method: 'DELETE' }, token, handleLogout);
                    setPosts((ps) => ps.filter((x) => x.id !== p.id));
                    showToast('🗑 Post deleted');
                  } catch (err: any) {
                    showToast(`✗ Failed: ${err.message}`);
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
        {posts.length === 0 && <p className={styles.pageSubtitle} style={{ textAlign: 'center', padding: '2rem' }}>No posts yet.</p>}
      </div>
    </div>
  );

  const renderDesign = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Design Controls</h1>
          <p className={styles.pageSubtitle}>Customize your site&apos;s visual identity — changes go live after saving</p>
        </div>
      </div>
      <div className={styles.designGrid}>
        <div className={styles.designCard}>
          <h3 className={styles.editTitle}>Primary Accent Color</h3>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginTop: '1rem' }}>
            <input type="color" value={designColor} onChange={(e) => setDesignColor(e.target.value)} className={styles.colorPicker} />
            <span className={styles.guestEmail}>{designColor}</span>
          </div>
          <div className={styles.colorSwatches}>
            {['#C9A84C', '#D4AF37', '#B8860B', '#8B6914', '#CD853F', '#DAA520'].map((c) => (
              <button
                key={c}
                type="button"
                className={`${styles.swatch} ${designColor === c ? styles.swatchActive : ''}`}
                style={{ background: c }}
                onClick={() => setDesignColor(c)}
              />
            ))}
          </div>
          <div style={{ marginTop: '1.5rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" className={styles.primaryBtn} onClick={saveDesign} disabled={saving}>
              <Save size={14} /> {saving ? 'Saving…' : 'Apply & Save'}
            </button>
            <button type="button" className={styles.ghostBtn} onClick={() => document.documentElement.style.setProperty('--gold', designColor)}>
              Preview
            </button>
          </div>
        </div>
        <div className={styles.designCard}>
          <h3 className={styles.editTitle}>Typography</h3>
          <p className={styles.pageSubtitle} style={{ marginTop: '0.75rem' }}>Display: Playfair Display</p>
          <p className={styles.pageSubtitle}>Body: Cormorant Garamond</p>
          <p className={styles.pageSubtitle}>UI: DM Sans</p>
          <div className={styles.fontPreview}>The Quick Brown Fox</div>
        </div>
        <div className={styles.designCard}>
          <h3 className={styles.editTitle}>Media Preview</h3>
          <p className={styles.pageSubtitle} style={{ marginTop: '0.75rem' }}>Select an image to preview or set as OG preview</p>
          <div className={styles.uploadArea}>
            <ImageIcon size={32} className={styles.uploadIcon} />
            <span className={styles.uploadText}>
              {uploadedPreview ? uploadedPreview.name : 'Click to select a local image'}
            </span>
            <input
              type="file"
              accept="image/*"
              className={styles.fileInput}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  setUploadedPreview({ name: file.name, dataUrl: String(reader.result) });
                  showToast(`✓ Loaded preview: ${file.name}`);
                };
                reader.readAsDataURL(file);
              }}
            />
          </div>
          {uploadedPreview && (
            <div style={{ marginTop: '0.75rem', fontSize: '0.76rem', color: 'var(--gold)' }}>
              Preview ready ({uploadedPreview.name})
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderSeo = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>SEO Settings</h1>
          <p className={styles.pageSubtitle}>Meta tags saved directly to your website</p>
        </div>
        <button type="button" className={styles.primaryBtn} onClick={saveSeo} disabled={saving}>
          <Save size={15} /> {saving ? 'Saving…' : 'Save & Go Live'}
        </button>
      </div>
      <div className={styles.editCard}>
        <div className={styles.editGrid}>
          <div className={styles.editField}>
            <label className={styles.editLabel}>Page Title</label>
            <input className={styles.editInput} value={seo.title} onChange={(e) => setSeo({ ...seo, title: e.target.value })} />
          </div>
          <div className={styles.editField}>
            <label className={styles.editLabel}>Focus Keywords</label>
            <input className={styles.editInput} value={seo.keywords} onChange={(e) => setSeo({ ...seo, keywords: e.target.value })} />
          </div>
          <div className={styles.editField} style={{ gridColumn: '1/-1' }}>
            <label className={styles.editLabel}>Meta Description</label>
            <textarea
              className={styles.editInput}
              style={{ minHeight: '80px', resize: 'vertical' }}
              value={seo.description}
              onChange={(e) => setSeo({ ...seo, description: e.target.value })}
            />
          </div>
          <div className={styles.editField}>
            <label className={styles.editLabel}>OG Image URL</label>
            <input className={styles.editInput} value={seo.ogImage} onChange={(e) => setSeo({ ...seo, ogImage: e.target.value })} />
          </div>
          <div className={styles.editField}>
            <label className={styles.editLabel}>Google Analytics ID</label>
            <input className={styles.editInput} value={seo.gaId} onChange={(e) => setSeo({ ...seo, gaId: e.target.value })} placeholder="G-XXXXXXXXXX" />
          </div>
          <div className={styles.editField} style={{ gridColumn: '1/-1' }}>
            <label className={styles.editLabel}>Site Verification Tag</label>
            <input className={styles.editInput} value={seo.verification} onChange={(e) => setSeo({ ...seo, verification: e.target.value })} />
          </div>
        </div>
      </div>
    </div>
  );

  const renderSecurity = () => (
    <div className={styles.content}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Security &amp; Session</h1>
          <p className={styles.pageSubtitle}>Manage your admin credentials and active JWT session</p>
        </div>
      </div>

      <div className={styles.editCard} style={{ marginBottom: '1.5rem' }}>
        <h3 className={styles.editTitle}>Authenticated Admin</h3>
        <div className={styles.editGrid}>
          <div className={styles.editField}>
            <span className={styles.editLabel}>Admin Name</span>
            <span className={styles.guestName}>{adminUser.name}</span>
          </div>
          <div className={styles.editField}>
            <span className={styles.editLabel}>Admin Email</span>
            <span className={styles.guestName}>{adminUser.email}</span>
          </div>
          <div className={styles.editField}>
            <span className={styles.editLabel}>Role &amp; Protection</span>
            <span className={styles.codBadge}>🛡 Role: {adminUser.role.toUpperCase()} · JWT Verified</span>
          </div>
          <div className={styles.editField}>
            <span className={styles.editLabel}>Last Login</span>
            <span className={styles.guestEmail}>{formatDateTime(adminUser.lastLoginAt)}</span>
          </div>
        </div>
      </div>

      <div className={styles.editCard} style={{ marginBottom: '1.5rem' }}>
        <h3 className={styles.editTitle}>Database Backup &amp; Export</h3>
        <p className={styles.pageSubtitle} style={{ marginBottom: '1rem' }}>
          Download a complete JSON snapshot of all orders, customers, reservations, menu, contacts, posts, and settings.
        </p>
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={async () => {
            try {
              const res = await apiCall<any>(`${API_URL}/api/backup`, {}, token, handleLogout);
              const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `rajscafe-backup-${new Date().toISOString().split('T')[0]}.json`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 2000);
              showToast('✓ Database backup downloaded');
            } catch (err: any) {
              showToast(`✗ Backup failed: ${err.message}`);
            }
          }}
        >
          <Save size={14} /> Download Full Database Backup (.json)
        </button>
      </div>

      <div className={styles.editCard}>
        <h3 className={styles.editTitle}>Change Admin Password</h3>
        <form onSubmit={handlePasswordChange} className={styles.editGrid}>
          <div className={styles.editField} style={{ gridColumn: '1/-1' }}>
            <label className={styles.editLabel}>Current Password</label>
            <input
              type="password"
              className={styles.editInput}
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              required
            />
          </div>
          <div className={styles.editField}>
            <label className={styles.editLabel}>New Password (min 6 chars)</label>
            <input
              type="password"
              className={styles.editInput}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              required
            />
          </div>
          <div className={styles.editField}>
            <label className={styles.editLabel}>Confirm New Password</label>
            <input
              type="password"
              className={styles.editInput}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
              required
            />
          </div>
          <div style={{ gridColumn: '1/-1', display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button type="submit" className={styles.primaryBtn} disabled={saving}>
              <Lock size={14} /> {saving ? 'Updating…' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return (
    <div className={styles.layout}>
      {/* Desktop Sidebar */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarLogo}>
          <span className={styles.logoGold}>✦</span>
          <div>
            <div className={styles.logoName}>Admin Panel</div>
            <div className={styles.logoSub}>Raj&apos;s Cafe</div>
          </div>
        </div>
        <nav className={styles.sidebarNav}>
          {navItems.map(({ key, icon: Icon, label, badge }) => (
            <button
              key={key}
              type="button"
              className={`${styles.navItem} ${tab === key ? styles.navActive : ''}`}
              onClick={() => setTab(key)}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
              {badge ? <span className={styles.navBadge}>{badge}</span> : null}
              <ChevronRight size={14} className={styles.navChev} />
            </button>
          ))}
        </nav>
        <div className={styles.sidebarFooter}>
          <button type="button" className={styles.logoutBtn} onClick={handleLogout}>
            <LogOut size={15} strokeWidth={1.8} /> Sign Out
          </button>
          <a href={SITE_URL} className={styles.viewSiteBtn} target="_blank" rel="noopener noreferrer">
            <Eye size={14} /> View Site
          </a>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <div className={styles.mobileTopBar}>
        <span className={styles.logoGold}>✦</span>
        <div style={{ flex: 1 }}>
          <div className={styles.logoName}>Admin Panel</div>
          <div className={styles.logoSub}>Raj&apos;s Cafe · {sseConnected ? 'Live' : 'Sync'}</div>
        </div>
        <button type="button" onClick={() => fetchAllRealtimeData(false)} className={styles.mobileViewSite} title="Sync">
          <RefreshCw size={15} />
        </button>
        <button type="button" onClick={handleLogout} className={styles.mobileViewSite} title="Sign Out">
          <LogOut size={15} />
        </button>
        <a href={SITE_URL} target="_blank" rel="noopener noreferrer" className={styles.mobileViewSite} title="View Site">
          <Eye size={16} />
        </a>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className={styles.mobileBottomNav}>
        {navItems.map(({ key, icon: Icon, label, badge }) => (
          <button
            key={key}
            type="button"
            className={`${styles.mobileNavBtn} ${tab === key ? styles.mobileNavActive : ''}`}
            onClick={() => setTab(key)}
          >
            <div className={styles.mobileNavIconWrap}>
              <Icon size={20} strokeWidth={1.8} />
              {badge ? <span className={styles.mobileNavBadge}>{badge}</span> : null}
            </div>
            <span className={styles.mobileNavLabel}>{label}</span>
          </button>
        ))}
      </nav>

      {/* Main Content */}
      <div className={styles.mainArea}>
        {connectionError && (
          <div
            style={{
              background: 'rgba(239,68,68,0.12)',
              borderBottom: '1px solid rgba(239,68,68,0.3)',
              color: '#FCA5A5',
              padding: '0.65rem 1.25rem',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <span>⚠ {connectionError}</span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className={styles.btnConfirm}
                onClick={() => fetchAllRealtimeData(false)}
              >
                Retry
              </button>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: '#FCA5A5', cursor: 'pointer', fontSize: '1rem' }}
                onClick={() => setConnectionError('')}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {loadingData ? (
          <div className={styles.content}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: '1rem' }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  border: '3px solid var(--border)',
                  borderTop: '3px solid var(--gold)',
                  borderRadius: '50%',
                  animation: 'spin 1s linear infinite',
                }}
              />
              <p style={{ color: 'var(--muted)' }}>Loading live data from database…</p>
            </div>
          </div>
        ) : (
          <>
            {tab === 'dashboard' && renderDashboard()}
            {tab === 'orders' && renderOrders()}
            {tab === 'menu' && renderMenu()}
            {tab === 'reservations' && renderReservations()}
            {tab === 'contacts' && renderContacts()}
            {tab === 'users' && renderUsers()}
            {tab === 'hours' && renderHours()}
            {tab === 'blog' && renderBlog()}
            {tab === 'design' && renderDesign()}
            {tab === 'seo' && renderSeo()}
            {tab === 'security' && renderSecurity()}
          </>
        )}
      </div>

      {/* New Reservation Modal */}
      {newResModal && (
        <div className={styles.modalOverlay} onClick={() => setNewResModal(false)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 className={styles.editTitle} style={{ margin: 0 }}>New Table Reservation</h3>
              <button type="button" className={styles.iconBtn} onClick={() => setNewResModal(false)}><X size={15} /></button>
            </div>
            {resError && <div className={styles.authError}>⚠ {resError}</div>}
            <form onSubmit={createAdminReservation} className={styles.editGrid}>
              <div className={styles.editField}>
                <label className={styles.editLabel}>Guest Name *</label>
                <input className={styles.editInput} value={resForm.name} onChange={(e) => setResForm({ ...resForm, name: e.target.value })} required />
              </div>
              <div className={styles.editField}>
                <label className={styles.editLabel}>10-Digit Phone *</label>
                <input
                  className={styles.editInput}
                  placeholder="9876543210"
                  maxLength={10}
                  value={resForm.phone}
                  onChange={(e) => setResForm({ ...resForm, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  required
                />
              </div>
              <div className={styles.editField} style={{ gridColumn: '1/-1' }}>
                <label className={styles.editLabel}>Email *</label>
                <input type="email" className={styles.editInput} value={resForm.email} onChange={(e) => setResForm({ ...resForm, email: e.target.value })} required />
              </div>
              <div className={styles.editField}>
                <label className={styles.editLabel}>Date *</label>
                <input type="date" className={styles.editInput} value={resForm.date} onChange={(e) => setResForm({ ...resForm, date: e.target.value })} required />
              </div>
              <div className={styles.editField}>
                <label className={styles.editLabel}>Time *</label>
                <input type="time" className={styles.editInput} value={resForm.time} onChange={(e) => setResForm({ ...resForm, time: e.target.value })} required />
              </div>
              <div className={styles.editField}>
                <label className={styles.editLabel}>Guests *</label>
                <input type="number" min={1} max={30} className={styles.editInput} value={resForm.guests} onChange={(e) => setResForm({ ...resForm, guests: e.target.value })} required />
              </div>
              <div className={styles.editField}>
                <label className={styles.editLabel}>Status</label>
                <select className={styles.editInput} value={resForm.status} onChange={(e) => setResForm({ ...resForm, status: e.target.value as 'pending' | 'confirmed' })}>
                  <option value="confirmed">Confirmed</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <div style={{ gridColumn: '1/-1', display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="submit" className={styles.primaryBtn}><Check size={14} /> Save Reservation</button>
                <button type="button" className={styles.ghostBtn} onClick={() => setNewResModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && <div className={styles.toast}>{toast}</div>}
    </div>
  );
}
