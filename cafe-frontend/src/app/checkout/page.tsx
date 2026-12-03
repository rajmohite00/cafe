'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CreditCard,
  Smartphone,
  Banknote,
  Wallet,
  CheckCircle,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { normalizeIndianPhone, validateEmail, validatePincodeFormat } from '@/lib/validation';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import styles from './checkout.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export default function CheckoutPage() {
  const { items, totalPrice, clearCart } = useCart();
  const { user, token, loading: authLoading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && (!user || !token)) {
      router.push('/login?redirect=/checkout');
    }
  }, [user, token, authLoading, router]);

  const [step, setStep] = useState<'details' | 'payment' | 'done'>('details');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);
  const [placedTotal, setPlacedTotal] = useState<number>(0);
  const [liveStatus, setLiveStatus] = useState<string>('Pending');
  const [liveMessage, setLiveMessage] = useState<string>('');

  // Real PIN code lookup state
  const [pinState, setPinState] = useState<{
    checking: boolean;
    verified: boolean;
    invalid: boolean;
    message: string;
    locality: string;
  }>({ checking: false, verified: false, invalid: false, message: '', locality: '' });

  const [form, setForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    address: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
  });

  useEffect(() => {
    if (user) {
      setForm((f) => ({
        ...f,
        name: f.name || user.name || '',
        phone: f.phone || (user.phone ? normalizeIndianPhone(user.phone).phone : ''),
        email: f.email || user.email || '',
      }));
    }
  }, [user]);

  // Real-time PIN lookup via India Post backend proxy
  useEffect(() => {
    const pin = form.pincode.trim();
    if (!pin) {
      setPinState({ checking: false, verified: false, invalid: false, message: '', locality: '' });
      return;
    }
    const fmt = validatePincodeFormat(pin);
    if (!fmt.valid) {
      setPinState({
        checking: false,
        verified: false,
        invalid: pin.length === 6,
        message: pin.length === 6 ? fmt.error : `${pin.length}/6 digits`,
        locality: '',
      });
      return;
    }

    let cancelled = false;
    const lookupPin = async () => {
      setPinState({ checking: true, verified: false, invalid: false, message: 'Verifying PIN code…', locality: '' });
      try {
        const res = await fetch(`${API_URL}/api/utils/pincode/${pin}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;

        // Only HTTP 400 (explicitly invalid PIN from India Post) marks PIN invalid
        if (res.status === 400 && data && data.verified === false) {
          setPinState({
            checking: false,
            verified: false,
            invalid: true,
            message: data.message || 'Invalid PIN code. No Indian post office found.',
            locality: '',
          });
          return;
        }

        if (res.ok && data?.success && data?.verified) {
          setForm((f) => ({
            ...f,
            city: data.city || f.city,
            state: data.state || f.state,
          }));
          setPinState({
            checking: false,
            verified: true,
            invalid: false,
            message: `Verified: ${data.locality ? `${data.locality}, ` : ''}${data.city}, ${data.state}`,
            locality: data.locality || '',
          });
          return;
        }

        // Fallback: query India Post directly if backend proxy returned 5xx/unavailable
        const directRes = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
        const directJson = await directRes.json();
        if (cancelled) return;
        const rec = Array.isArray(directJson) ? directJson[0] : null;
        if (rec?.Status === 'Success' && Array.isArray(rec.PostOffice) && rec.PostOffice.length > 0) {
          const po = rec.PostOffice[0];
          const city = po.District || po.Block || po.Division || '';
          const state = po.State || '';
          setForm((f) => ({ ...f, city: city || f.city, state: state || f.state }));
          setPinState({
            checking: false,
            verified: true,
            invalid: false,
            message: `Verified: ${po.Name ? `${po.Name}, ` : ''}${city}, ${state}`,
            locality: po.Name || '',
          });
          return;
        }
        if (rec?.Status === 'Error') {
          setPinState({
            checking: false,
            verified: false,
            invalid: true,
            message: 'Invalid PIN code. No Indian post office found for this PIN code.',
            locality: '',
          });
          return;
        }

        setPinState({
          checking: false,
          verified: false,
          invalid: false,
          message: '6-digit PIN format valid (enter City & State)',
          locality: '',
        });
      } catch {
        if (!cancelled) {
          setPinState({
            checking: false,
            verified: false,
            invalid: false,
            message: '6-digit PIN format valid (enter City & State)',
            locality: '',
          });
        }
      }
    };

    const timer = setTimeout(lookupPin, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.pincode]);

  // Live order status polling after placement
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (placedOrderId && step === 'done' && token) {
      const checkStatus = async () => {
        try {
          const res = await fetch(`${API_URL}/api/orders/${placedOrderId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = await res.json();
          if (data.success && data.data) {
            setLiveStatus(data.data.status);
            setLiveMessage(data.data.adminMessage || '');
          }
        } catch (e) {
          console.error('Polling error', e);
        }
      };
      checkStatus();
      interval = setInterval(checkStatus, 5000);
    }
    return () => clearInterval(interval);
  }, [placedOrderId, step, token]);

  const gst = Math.round(totalPrice * 0.05);
  const delivery = totalPrice > 0 ? 40 : 0;
  const grandTotal = totalPrice + gst + delivery;

  const phoneCheck = normalizeIndianPhone(form.phone);
  const emailCheck = form.email ? validateEmail(form.email) : { valid: false, email: '', error: 'Email is required.' };
  const pinFormatCheck = validatePincodeFormat(form.pincode);

  const handleContinueToPayment = () => {
    setFormError('');
    if (form.name.trim().length < 2) {
      setFormError('Please enter your full name (minimum 2 characters).');
      return;
    }
    if (!phoneCheck.valid) {
      setFormError(phoneCheck.error);
      return;
    }
    if (!emailCheck.valid) {
      setFormError(emailCheck.error);
      return;
    }
    if (form.address.trim().length < 5) {
      setFormError('Please enter a complete delivery street address (House/Flat No, Street, Area).');
      return;
    }
    if (!pinFormatCheck.valid || pinState.invalid) {
      setFormError(pinState.invalid ? pinState.message : pinFormatCheck.error);
      return;
    }
    if (form.city.trim().length < 2) {
      setFormError('Please enter your delivery city.');
      return;
    }
    setStep('payment');
  };

  const handlePlaceOrder = async () => {
    setFormError('');
    if (!token) {
      router.push('/login?redirect=/checkout');
      return;
    }

    setLoading(true);
    try {
      const fullAddress = `${form.address.trim()}${form.landmark.trim() ? `, Near ${form.landmark.trim()}` : ''}, ${form.city.trim()}${form.state.trim() ? `, ${form.state.trim()}` : ''} - ${pinFormatCheck.pincode}`;

      const orderPayload = {
        customerName: form.name.trim(),
        customerEmail: emailCheck.email,
        customerPhone: phoneCheck.phone,
        address: fullAddress,
        streetAddress: form.address.trim(),
        landmark: form.landmark.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        pincode: pinFormatCheck.pincode,
        pincodeVerified: pinState.verified,
        paymentMethod: 'cod',
        items: items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          price: item.price,
        })),
      };

      const response = await fetch(`${API_URL}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(orderPayload),
      });

      if (response.status === 401) {
        logout();
        router.push('/login?redirect=/checkout');
        return;
      }

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data?.message || `Failed to place order (${response.status})`);
      }

      setPlacedOrderId(data.data._id);
      setPlacedTotal(data.data.totalAmount ?? grandTotal);

      if (user?.id) {
        const cacheKey = `cafe_orders_${user.id}`;
        const existing = localStorage.getItem(cacheKey);
        const cached = existing ? JSON.parse(existing) : [];
        localStorage.setItem(cacheKey, JSON.stringify([data.data, ...cached]));
      }

      clearCart();
      setStep('done');
    } catch (error: any) {
      setFormError(error.message || 'There was an error placing your order. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (items.length === 0 && step !== 'done') {
    return (
      <>
        <Navbar light />
        <main className={styles.main}>
          <div className={`container ${styles.empty}`}>
            <h2>No items to checkout</h2>
            <Link href="/#menu" className="btn-primary">Browse Menu</Link>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  if (step === 'done') {
    return (
      <>
        <Navbar light />
        <main className={styles.main}>
          <div className={`container ${styles.successWrap}`}>
            <div className={styles.successCard}>
              <CheckCircle size={72} color="#2e7d32" strokeWidth={1.5} />
              <h1 className={styles.successTitle}>Order Placed! 🎉</h1>
              <p className={styles.successMsg}>
                Thank you for your order at <strong>Raj&apos;s Cafe</strong>! Your meal is being prepared
                and will be ready in approximately <strong>25–35 minutes</strong>.
              </p>
              <div className={styles.successDetails}>
                <div className={styles.successRow}>
                  <span>Order ID</span>
                  <span className={styles.successVal}>
                    RJC-{placedOrderId ? placedOrderId.slice(-8).toUpperCase() : '------'}
                  </span>
                </div>
                <div className={styles.successRow}>
                  <span>Order Status</span>
                  <span
                    className={styles.successVal}
                    style={{
                      color:
                        liveStatus === 'Cancelled'
                          ? '#f87171'
                          : liveStatus === 'Completed'
                          ? '#4ade80'
                          : liveStatus === 'Preparing'
                          ? '#60a5fa'
                          : liveStatus === 'Ready'
                          ? '#a78bfa'
                          : '#fbbf24',
                      fontWeight: 700,
                    }}
                  >
                    {liveStatus === 'Pending'
                      ? '⏳ Pending'
                      : liveStatus === 'Preparing'
                      ? '👨‍🍳 Preparing'
                      : liveStatus === 'Ready'
                      ? '🔔 Ready for Pickup'
                      : liveStatus === 'Completed'
                      ? '✅ Completed'
                      : liveStatus === 'Cancelled'
                      ? '❌ Cancelled'
                      : liveStatus}
                  </span>
                </div>
                {liveMessage && (
                  <div className={styles.adminNote}>
                    <strong>Note from Cafe:</strong> {liveMessage}
                  </div>
                )}
                <div className={styles.successRow}>
                  <span>Payment</span>
                  <span className={styles.successVal}>Cash on Delivery (COD)</span>
                </div>
                <div className={styles.successRow}>
                  <span>Amount Payable (COD)</span>
                  <span className={`${styles.successVal} ${styles.successAmt}`}>₹{placedTotal || grandTotal}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '0.5rem' }}>
                <Link href="/orders" className="btn-primary">📋 Track My Order</Link>
                <Link href="/" className="btn-outline">Back to Home</Link>
              </div>
            </div>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Navbar light />
      <main className={styles.main}>
        <div className="container">
          <div className={styles.header}>
            <Link href="/cart" className={styles.backLink}><ArrowLeft size={16} /> Back to Cart</Link>
            <h1 className={styles.title}>Checkout</h1>
            <span className={styles.secure}><Lock size={14} /> Secure Checkout</span>
          </div>

          <div className={styles.steps}>
            <div className={`${styles.step} ${step === 'details' ? styles.stepActive : styles.stepDone}`}>
              <span>1</span> Delivery Details
            </div>
            <div className={styles.stepLine} />
            <div className={`${styles.step} ${step === 'payment' ? styles.stepActive : ''}`}>
              <span>2</span> Payment (COD)
            </div>
          </div>

          <div className={styles.layout}>
            <div className={styles.formSide}>
              {step === 'details' && (
                <div className={styles.card}>
                  <h2 className={styles.cardTitle}>Delivery Details</h2>
                  {formError && <div className={styles.errorBanner}>⚠️ {formError}</div>}

                  <div className={styles.formGrid}>
                    <div className="form-group">
                      <label className="form-label">Full Name *</label>
                      <input
                        className="form-input"
                        name="name"
                        value={form.name}
                        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="Raj Kumar"
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">Phone Number (10 Digits) *</label>
                      <input
                        className="form-input"
                        name="phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={form.phone}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            phone: e.target.value.replace(/\D/g, '').slice(0, 10),
                          }))
                        }
                        placeholder="9876543210"
                        required
                      />
                      {form.phone && (
                        <span className={phoneCheck.valid ? styles.fieldHintOk : styles.fieldHintErr}>
                          {phoneCheck.valid
                            ? '✓ Valid 10-digit mobile number'
                            : `${form.phone.length}/10 digits · ${phoneCheck.error}`}
                        </span>
                      )}
                    </div>

                    <div className="form-group" style={{ gridColumn: '1/-1' }}>
                      <label className="form-label">Email Address *</label>
                      <input
                        className="form-input"
                        name="email"
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                        placeholder="raj@example.com"
                        required
                      />
                    </div>

                    <div className="form-group" style={{ gridColumn: '1/-1' }}>
                      <label className="form-label">Delivery Address *</label>
                      <input
                        className="form-input"
                        name="address"
                        value={form.address}
                        onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                        placeholder="House/Flat No, Street, Area"
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">PIN Code (6 Digits) *</label>
                      <input
                        className="form-input"
                        name="pincode"
                        inputMode="numeric"
                        maxLength={6}
                        value={form.pincode}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                          }))
                        }
                        placeholder="110001"
                        required
                      />
                      {pinState.message && (
                        <span
                          className={
                            pinState.invalid
                              ? styles.fieldHintErr
                              : pinState.verified
                              ? styles.fieldHintOk
                              : styles.fieldHintInfo
                          }
                        >
                          {pinState.verified ? `✓ ${pinState.message}` : pinState.message}
                        </span>
                      )}
                    </div>

                    <div className="form-group">
                      <label className="form-label">Landmark (Optional)</label>
                      <input
                        className="form-input"
                        name="landmark"
                        value={form.landmark}
                        onChange={(e) => setForm((f) => ({ ...f, landmark: e.target.value }))}
                        placeholder="Near Metro Station / Park"
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">City *</label>
                      <input
                        className="form-input"
                        name="city"
                        value={form.city}
                        onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                        placeholder="New Delhi"
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">State *</label>
                      <input
                        className="form-input"
                        name="state"
                        value={form.state}
                        onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                        placeholder="Delhi"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    className={styles.nextBtn}
                    disabled={pinState.checking}
                    onClick={handleContinueToPayment}
                  >
                    {pinState.checking ? 'Verifying PIN Code…' : 'Continue to Payment →'}
                  </button>
                </div>
              )}

              {step === 'payment' && (
                <div className={styles.card}>
                  <h2 className={styles.cardTitle}>Payment Method</h2>
                  {formError && <div className={styles.errorBanner}>⚠️ {formError}</div>}

                  <div className={styles.methods}>
                    {/* Active COD option */}
                    <button type="button" className={`${styles.method} ${styles.methodActive}`}>
                      <span className={styles.methodIcon}><Banknote size={20} /></span>
                      <div>
                        <span className={styles.methodLabel}>Cash on Delivery (COD)</span>
                        <span className={styles.methodDesc}>Pay in cash when your order arrives at your doorstep</span>
                      </div>
                      <span className={styles.methodRadio}>●</span>
                    </button>

                    {/* Coming soon disabled options */}
                    {[
                      { id: 'upi', label: 'UPI / QR Code', icon: <Smartphone size={20} />, desc: 'GPay, PhonePe, Paytm' },
                      { id: 'card', label: 'Credit / Debit Card', icon: <CreditCard size={20} />, desc: 'Visa, Mastercard, RuPay' },
                      { id: 'wallet', label: 'Digital Wallets', icon: <Wallet size={20} />, desc: 'Amazon Pay, Mobikwik' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        disabled
                        aria-disabled="true"
                        className={`${styles.method} ${styles.methodDisabled}`}
                      >
                        <span className={styles.methodIcon}>{m.icon}</span>
                        <div>
                          <span className={styles.methodLabel}>{m.label}</span>
                          <span className={styles.methodDesc}>{m.desc}</span>
                        </div>
                        <span className={styles.comingSoonBadge}>Coming Soon</span>
                      </button>
                    ))}
                  </div>

                  <div className={styles.payInputs}>
                    <div className={styles.codNote}>
                      💵 <strong>Cash on Delivery Selected:</strong> Please keep{' '}
                      <strong>₹{grandTotal}</strong> ready when our delivery partner arrives at{' '}
                      <strong>{form.address}, {form.city} - {form.pincode}</strong>. Other online payment methods are coming soon!
                    </div>
                  </div>

                  <div className={styles.payActions}>
                    <button type="button" className={styles.backStepBtn} onClick={() => setStep('details')}>
                      ← Change Details
                    </button>
                    <button
                      type="button"
                      className={styles.placeOrderBtn}
                      onClick={handlePlaceOrder}
                      disabled={loading}
                    >
                      {loading ? (
                        <span className={styles.spinner}>⏳ Placing Order…</span>
                      ) : (
                        <><ShieldCheck size={16} /> Place COD Order — ₹{grandTotal}</>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <aside className={styles.summary}>
              <h2 className={styles.summaryTitle}>Order Summary</h2>
              <div className={styles.summaryItems}>
                {items.map((item) => (
                  <div key={item.slug} className={styles.summaryItem}>
                    <span>{item.name} × {item.quantity}</span>
                    <span>₹{item.price * item.quantity}</span>
                  </div>
                ))}
              </div>
              <div className={styles.summaryDivider} />
              <div className={styles.summaryLines}>
                <div className={styles.summaryLine}><span>Subtotal</span><span>₹{totalPrice}</span></div>
                <div className={styles.summaryLine}><span>GST (5%)</span><span>₹{gst}</span></div>
                <div className={styles.summaryLine}><span>Delivery</span><span>₹{delivery}</span></div>
                <div className={`${styles.summaryLine} ${styles.totalLine}`}><span>Total (COD)</span><span>₹{grandTotal}</span></div>
              </div>
              <div className={styles.trustBadge}>
                <ShieldCheck size={14} color="#2e7d32" />
                <span>Verified Address &amp; 100% Secure</span>
              </div>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
