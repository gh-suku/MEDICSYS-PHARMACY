import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import { AppLink, useRouter } from '../router/RouterContext';
import {
  completeQrVerification,
  fetchQrDeliveries,
  lookupQrVerification,
} from '../services/servicesApi';

function parseQrScannedString(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return null;

  try {
    const parsedUrl = new URL(raw, 'https://medicsyspharmacy.in');
    const id = parsedUrl.searchParams.get('id') || parsedUrl.searchParams.get('ref') || '';
    const name = parsedUrl.searchParams.get('name') || '';
    const type = parsedUrl.searchParams.get('type') || 'auto';
    const token = parsedUrl.searchParams.get('token') || '';
    const stage = parsedUrl.searchParams.get('stage') || '';
    if (id && name) {
      return { type, id, name, token, stage };
    }
  } catch {
    // Try JSON payload fallback
  }

  if (raw.startsWith('{')) {
    try {
      const json = JSON.parse(raw);
      const id = json.id || json.refNumber || json.orderId || '';
      const name = json.name || json.customerName || '';
      if (id && name) {
        return {
          type: json.type || 'auto',
          id: String(id),
          name: String(name),
          token: String(json.token || ''),
          stage: String(json.stage || ''),
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Role-Gated Delivery & QR Verification Desk (`/scan-qr`).
 * Accessible ONLY to Admin-assigned delivery/staff user accounts and signed-in Admins.
 * Supports:
 * 1. Live list of assigned & pending Satanpur Home Delivery orders.
 * 2. Opening a QR verification pass by Name + Order/Booking ID (or QR URL).
 * 3. Live camera QR scan or QR image upload via `jsQR`.
 * 4. Confirming & marking the delivery / consultation / lab test as Done (`completed`).
 */
export function ScanQrPage({ currentUser = null }) {
  const { search } = useRouter();
  const [authState, setAuthState] = useState('checking'); // 'checking' | 'authorized' | 'denied'
  const [authMessage, setAuthMessage] = useState('');
  const [actor, setActor] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [deliveriesTotal, setDeliveriesTotal] = useState(0);
  const [deliveriesHasMore, setDeliveriesHasMore] = useState(false);
  const [loadingMoreDeliveries, setLoadingMoreDeliveries] = useState(false);

  const [recordType, setRecordType] = useState('auto');
  const [customerName, setCustomerName] = useState('');
  const [refNumber, setRefNumber] = useState('');

  const [loading, setLoading] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [record, setRecord] = useState(null);

  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastAutoScanSearchRef = useRef('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const loadDeliveryDesk = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setAuthState('checking');
      setAuthMessage('');
    }
    try {
      const res = await fetchQrDeliveries({ offset: 0, limit: CATALOG_PAGE_SIZE });
      const list = Array.isArray(res?.deliveries) ? res.deliveries : [];
      setActor(res?.actor || null);
      setDeliveries(list);
      setDeliveriesTotal(Number(res?.total ?? list.length));
      setDeliveriesHasMore(Boolean(res?.hasMore));
      setAuthState('authorized');
    } catch (err) {
      setDeliveries([]);
      setActor(null);
      if (err.status === 401 || err.status === 403) {
        setAuthState('denied');
        setAuthMessage(
          err.message ||
            'Only authorized delivery partners can access the Delivery & QR Desk.'
        );
      } else {
        setAuthState('authorized');
        setErrorMsg(err.message || 'Unable to load deliveries.');
      }
    }
  }, []);

  const handleLoadMoreDeliveries = async () => {
    if (loadingMoreDeliveries || !deliveriesHasMore) return;
    setLoadingMoreDeliveries(true);
    try {
      const res = await fetchQrDeliveries({
        offset: deliveries.length,
        limit: CATALOG_PAGE_SIZE,
      });
      const next = Array.isArray(res?.deliveries) ? res.deliveries : [];
      setDeliveries((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        return [...prev, ...next.filter((d) => !seen.has(d.id))];
      });
      setDeliveriesTotal(Number(res?.total ?? deliveries.length + next.length));
      setDeliveriesHasMore(Boolean(res?.hasMore));
    } finally {
      setLoadingMoreDeliveries(false);
    }
  };

  useEffect(() => {
    loadDeliveryDesk();
  }, [loadDeliveryDesk, currentUser?.id, currentUser?.canScanQr]);

  const runLookup = useCallback(async ({ type, name, id, token = '', stage = '' }) => {
    setErrorMsg('');
    setStatusMsg('');
    setLoading(true);
    try {
      const res = await lookupQrVerification({
        type: type === 'auto' ? '' : type,
        name,
        refNumber: id,
        token,
        stage: stage === 'auto' ? '' : stage,
      });
      setRecord(res.record);
      if (res.record?.isDone) {
        setStatusMsg('This order or booking is already marked as Done / Completed.');
      } else if (res.record?.isOutForDelivery) {
        setStatusMsg(
          'This delivery order is Out for Delivery. Scan the customer QR image at handover to mark Done.'
        );
      }
    } catch (err) {
      setRecord(null);
      setErrorMsg(err.message || 'Could not find a matching record.');
    } finally {
      setLoading(false);
    }
  }, []);

  const executeQrScanConfirm = useCallback(
    async ({ type = 'auto', name = '', id = '', token = '', stage = '' }) => {
      if (!token) {
        setErrorMsg(
          'Scanned QR code is missing a verification token. Please scan the complete Medicsys QR image.'
        );
        return;
      }
      setErrorMsg('');
      setStatusMsg('');
      setCompleting(true);
      try {
        const res = await completeQrVerification({
          type: type === 'auto' ? '' : type,
          refNumber: id,
          name,
          token,
          stage: stage === 'auto' ? '' : stage,
        });
        setRecord(res.record);
        if (res.qrStage === 'dispatch') {
          setStatusMsg(
            res.alreadyOutForDelivery
              ? `${res.record.refNumber} is already in your delivery bag (Out for Delivery). Scan the customer's QR image at doorstep to mark Done.`
              : `Picked up ${res.record.refNumber} into your bag — order is now OUT FOR DELIVERY!`
          );
        } else {
          setStatusMsg(
            res.alreadyCompleted
              ? `${res.record.typeLabel} ${res.record.refNumber} was already marked as Done.`
              : `${res.record.typeLabel} ${res.record.refNumber} has been scanned and marked as DONE!`
          );
        }
        await loadDeliveryDesk({ silent: true });
      } catch (err) {
        setErrorMsg(err.message || 'Unable to verify scanned QR code.');
      } finally {
        setCompleting(false);
      }
    },
    [loadDeliveryDesk]
  );

  useEffect(() => {
    if (authState !== 'authorized') return;
    const rawSearch = String(search || '');
    if (!rawSearch || lastAutoScanSearchRef.current === rawSearch) return;
    const params = new URLSearchParams(rawSearch);
    const id = params.get('id') || '';
    const name = params.get('name') || '';
    const type = params.get('type') || 'auto';
    const token = params.get('token') || '';
    const stage = params.get('stage') || 'auto';
    if (id || name) {
      lastAutoScanSearchRef.current = rawSearch;
      setRecordType(type);
      setCustomerName(name);
      setRefNumber(id);
      if (token) {
        executeQrScanConfirm({ type, name, id, token, stage });
      } else if (id && name) {
        runLookup({ type, name, id, stage });
      }
    }
  }, [search, authState, executeQrScanConfirm, runLookup]);

  const handleDecodedQr = useCallback(
    async (rawText) => {
      const parsed = parseQrScannedString(rawText);
      if (!parsed) {
        setErrorMsg('Scanned QR code does not contain a valid Medicsys Name and Order/Booking ID.');
        return;
      }
      stopCamera();
      setRecordType(parsed.type || 'auto');
      setCustomerName(parsed.name);
      setRefNumber(parsed.id);
      await executeQrScanConfirm(parsed);
    },
    [executeQrScanConfirm, stopCamera]
  );

  const startCameraScanner = async () => {
    setErrorMsg('');
    setStatusMsg('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'Camera scanning is unavailable in this browser. Upload a QR image or enter Name + Order/Booking ID below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);

      window.requestAnimationFrame(() => {
        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        videoEl.setAttribute('playsinline', 'true');
        videoEl.play().catch(() => {});

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        const tick = () => {
          if (!streamRef.current || !videoRef.current) return;
          if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && ctx) {
            canvas.width = videoEl.videoWidth;
            canvas.height = videoEl.videoHeight;
            ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'dontInvert',
            });
            if (code?.data) {
              handleDecodedQr(code.data);
              return;
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      });
    } catch {
      stopCamera();
      setErrorMsg(
        'Camera permission was denied or no camera was detected. Use QR image upload or Name + ID lookup instead.'
      );
    }
  };

  const handleQrImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');

    try {
      const imgUrl = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Invalid image file'));
        image.src = imgUrl;
      });
      URL.revokeObjectURL(imgUrl);

      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (!code?.data) {
        setErrorMsg('No readable QR code was found in that image. Try entering Name and Order/Booking ID.');
        return;
      }
      await handleDecodedQr(code.data);
    } catch {
      setErrorMsg('Could not read that QR image file. Please try Name + Order/Booking ID lookup.');
    } finally {
      e.target.value = '';
    }
  };

  const handleLookupSubmit = async (e) => {
    e.preventDefault();
    await runLookup({
      type: recordType,
      name: customerName,
      id: refNumber,
    });
  };

  const handleCompleteBooking = async () => {
    if (!record || record.type === 'order') return;
    setErrorMsg('');
    setStatusMsg('');
    setCompleting(true);
    try {
      const res = await completeQrVerification({
        type: record.type,
        refNumber: record.refNumber,
        name: record.customerName,
      });
      setRecord(res.record);
      setStatusMsg(
        res.alreadyCompleted
          ? `${res.record.typeLabel} ${res.record.refNumber} was already marked as Done.`
          : `${res.record.typeLabel} ${res.record.refNumber} has been confirmed and marked as Done!`
      );
      await loadDeliveryDesk({ silent: true });
    } catch (err) {
      setErrorMsg(err.message || 'Unable to mark booking as Done.');
    } finally {
      setCompleting(false);
    }
  };

  if (authState === 'checking') {
    return (
      <section className="section page-hero-surface catalog-page-section">
        <div className="container">
          <div className="card catalog-empty-card">
            <span className="eyebrow-badge">
              <QrCode size={15} aria-hidden="true" />
              Delivery &amp; QR Desk
            </span>
            <h1 className="page-title">Verifying Delivery Staff Access...</h1>
            <p className="benefit-card__desc">
              Checking whether your account is assigned for delivery QR verification.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (authState === 'denied') {
    return (
      <section className="section page-hero-surface catalog-page-section">
        <div className="container">
          <div className="card catalog-empty-card">
            <span className="eyebrow-badge">
              <Lock size={15} aria-hidden="true" />
              Authorized Delivery Staff Only
            </span>
            <h1 className="page-title">
              Delivery &amp; <span className="text-accent">QR Verification Desk</span>
            </h1>
            <p className="section-subtitle">
              {authMessage ||
                'This delivery verification desk is restricted to authorized Medicsys Pharmacy delivery staff.'}
            </p>
            <div className="services-cta-group">
              {currentUser ? (
                <AppLink to="/account" className="btn btn--primary btn--sm">
                  Go to Account Settings
                </AppLink>
              ) : (
                <AppLink to="/login" className="btn btn--primary btn--sm">
                  Sign In as Assigned Staff
                </AppLink>
              )}
              <AppLink to="/" className="btn btn--secondary btn--sm">
                Back to Homepage
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const pendingDeliveries = deliveries.filter(
    (d) => d.orderStatus !== 'completed' && d.orderStatus !== 'cancelled'
  );
  const myBagDeliveries = pendingDeliveries.filter(
    (d) => d.assignedToMe || d.orderStatus === 'out_for_delivery'
  );
  const waitingPickupDeliveries = pendingDeliveries.filter(
    (d) => !d.assignedToMe && d.orderStatus !== 'out_for_delivery'
  );
  const completedDeliveries = deliveries.filter((d) => d.orderStatus === 'completed');

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <div className="section-header">
          <span className="eyebrow-badge">
            <QrCode size={15} aria-hidden="true" />
            Delivery &amp; QR Verification Desk
          </span>
          <h1 className="page-title">
            Scan &amp; Confirm <span className="text-accent">Delivery or Booking QR</span>
          </h1>
          <p className="section-subtitle">
            {actor?.fullName ? `Signed in as ${actor.fullName} (${actor.email}). ` : ''}
            Scan the pharmacy Pickup QR to collect an order into your bag (Out for Delivery), or
            scan the customer&apos;s QR pass at doorstep to mark Done automatically.
          </p>
        </div>

        <div className="checkout-layout">
          <div className="checkout-main-col">
            {errorMsg && (
              <div className="auth-error-box" role="alert">
                <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusMsg && (
              <div className="auth-success-box" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <CheckCircle2 size={17} className="text-primary-brand" aria-hidden="true" />
                  <span>{statusMsg}</span>
                </span>
              </div>
            )}

            <div className="card checkout-step-card">
              <div className="auth-row-between">
                <div>
                  <h2 className="auth-card__title">Scan QR Code</h2>
                  <p className="benefit-card__desc">
                    Use your camera or upload a QR image. Scanning a pharmacy{' '}
                    <strong>Pickup QR</strong> assigns the order to you (Out for Delivery), and
                    scanning the <strong>Customer QR</strong> marks it Done immediately.
                  </p>
                </div>
                <span className="card-pill-tag">
                  {completing ? 'Verifying QR...' : 'Instant Scan'}
                </span>
              </div>

              <div className="services-cta-group">
                {!cameraActive ? (
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={completing}
                    onClick={startCameraScanner}
                  >
                    <Camera size={16} aria-hidden="true" />
                    <span>Scan with Camera</span>
                  </button>
                ) : (
                  <button type="button" className="btn btn--secondary" onClick={stopCamera}>
                    <X size={16} aria-hidden="true" />
                    <span>Stop Camera</span>
                  </button>
                )}

                <label className="btn btn--secondary" style={{ cursor: 'pointer' }}>
                  <Upload size={16} aria-hidden="true" />
                  <span>Upload QR Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={completing}
                    onChange={handleQrImageUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>

              {cameraActive && (
                <div className="qr-scanner-frame">
                  <video ref={videoRef} className="qr-scanner-video" muted playsInline />
                  <p className="benefit-card__desc">
                    Point your camera at the Pharmacy Pickup QR or Customer Verification QR code...
                  </p>
                </div>
              )}

              <details className="benefit-card" style={{ marginTop: 'var(--space-sm)' }}>
                <summary className="field-label" style={{ cursor: 'pointer' }}>
                  Manual Status Check / Clinic Booking Lookup by Name &amp; ID
                </summary>
                <form
                  className="auth-form"
                  style={{ marginTop: 'var(--space-sm)' }}
                  onSubmit={handleLookupSubmit}
                >
                  <div className="checkout-distance-pills" role="group" aria-label="Booking type">
                    {[
                      { id: 'auto', label: 'Auto-Detect' },
                      { id: 'order', label: 'Home Delivery' },
                      { id: 'doctor', label: 'Doctor Consultancy' },
                      { id: 'lab_test', label: 'Lab Test' },
                      { id: 'physiotherapy', label: 'Physiotherapy' },
                      { id: 'vaccination', label: 'Vaccination' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`policy-pill-link ${
                          recordType === opt.id ? 'policy-pill-link--active' : ''
                        }`}
                        onClick={() => setRecordType(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">Customer / Patient Name</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Ramesh Kumar"
                        minLength={2}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        required
                      />
                    </label>

                    <label className="field-group">
                      <span className="field-label">Order / Booking ID</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. MED-20261209-ABC123"
                        minLength={4}
                        value={refNumber}
                        onChange={(e) => setRefNumber(e.target.value.toUpperCase())}
                        required
                      />
                    </label>
                  </div>

                  <div className="services-cta-group">
                    <button type="submit" className="btn btn--secondary btn--sm" disabled={loading}>
                      <Search size={15} aria-hidden="true" />
                      <span>{loading ? 'Looking up...' : 'Check Status'}</span>
                    </button>
                  </div>
                </form>
              </details>
            </div>

            {record && (
              <div className="card checkout-step-card">
                <div className="auth-row-between">
                  <div>
                    <span className="eyebrow-badge">
                      <ShieldCheck size={14} aria-hidden="true" />
                      {record.typeLabel}
                    </span>
                    <h2 className="auth-card__title" style={{ marginTop: 'var(--space-xs)' }}>
                      {record.refNumber} &mdash; {record.customerName}
                    </h2>
                  </div>
                  <span className={record.isDone ? 'eyebrow-badge' : 'card-pill-tag'}>
                    {record.isDone
                      ? 'DONE / COMPLETED'
                      : record.status === 'out_for_delivery'
                        ? 'OUT FOR DELIVERY'
                        : String(record.status || '').toUpperCase()}
                  </span>
                </div>

                <div className="cart-summary-box">
                  <div className="auth-row-between">
                    <span className="benefit-card__desc">Details</span>
                    <strong>{record.summary}</strong>
                  </div>
                  {record.assignedDeliveryName && (
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">Assigned Partner</span>
                      <strong>{record.assignedDeliveryName}</strong>
                    </div>
                  )}
                  <div className="auth-row-between">
                    <span className="benefit-card__desc">Phone</span>
                    <span>{record.customerPhone}</span>
                  </div>
                  <div className="auth-row-between">
                    <span className="benefit-card__desc">Payment</span>
                    <span>
                      {record.paymentMethod === 'razorpay' ? 'Razorpay' : 'Offline'} (
                      {record.paymentStatus}) &bull;{' '}
                      <strong>₹{Number(record.totalInr).toFixed(2)}</strong>
                    </span>
                  </div>
                  {record.verifiedAt && (
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">Verified At</span>
                      <span>{String(record.verifiedAt).slice(0, 19).replace('T', ' ')} UTC</span>
                    </div>
                  )}
                </div>

                {Array.isArray(record.items) && record.items.length > 0 && (
                  <div className="checkout-items-list">
                    {record.items.map((item, idx) => (
                      <div key={`${item.name}-${idx}`} className="cart-item-row">
                        <span className="tip-row-card__title">
                          {item.name} &times; {item.quantity}
                        </span>
                        <strong>₹{Number(item.lineTotalInr).toFixed(2)}</strong>
                      </div>
                    ))}
                  </div>
                )}

                {record.type === 'order' && !record.isDone && (
                  <div className="demo-notice">
                    {record.isOutForDelivery
                      ? 'This order is Out for Delivery. Scan the customer’s QR image on handover using Camera or Upload QR Image above to mark it Done.'
                      : 'Scan the pharmacy Pickup QR to collect this order into your bag, or scan the customer’s QR image upon delivery.'}
                  </div>
                )}

                <div className="services-cta-group">
                  {record.type !== 'order' && !record.isDone && (
                    <button
                      type="button"
                      className="btn btn--accent"
                      disabled={completing}
                      onClick={handleCompleteBooking}
                    >
                      <CheckCircle2 size={17} aria-hidden="true" />
                      <span>
                        {completing ? 'Marking as Done...' : 'Confirm & Mark Booking Done'}
                      </span>
                    </button>
                  )}
                  <AppLink to="/" className="btn btn--secondary">
                    Back to Homepage
                  </AppLink>
                </div>
              </div>
            )}

            <div className="card checkout-step-card">
              <div className="auth-row-between">
                <div>
                  <span className="eyebrow-badge">
                    <Truck size={14} aria-hidden="true" />
                    Satanpur Home Delivery Queue
                  </span>
                  <h2 className="auth-card__title" style={{ marginTop: 'var(--space-xs)' }}>
                    In Your Bag ({myBagDeliveries.length})
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => loadDeliveryDesk({ silent: true })}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Refresh</span>
                </button>
              </div>

              {myBagDeliveries.length === 0 ? (
                <p className="benefit-card__desc">
                  No orders assigned to your bag yet. Scan the pharmacy Pickup QR on an order to
                  collect it and mark it Out for Delivery.
                </p>
              ) : (
                <div className="admin-item-list">
                  {myBagDeliveries.map((del) => (
                    <div key={del.id} className="cart-item-row">
                      <div>
                        <div className="admin-item-row__title">
                          <span className="tip-row-card__title">{del.orderNumber}</span>
                          <span className="card-pill-tag">{del.orderStatus}</span>
                          {del.assignedToMe && (
                            <span className="eyebrow-badge">In Your Bag</span>
                          )}
                        </div>
                        <div className="tip-row-card__desc">
                          {del.customerName} ({del.customerPhone}) &bull;{' '}
                          <strong>₹{Number(del.totalInr).toFixed(2)}</strong> ({del.paymentStatus})
                        </div>
                        <div className="benefit-card__desc">
                          {del.addressLine} ({del.distanceKm} km)
                          {del.assignedDeliveryName
                            ? ` • Partner: ${del.assignedDeliveryName}`
                            : ''}
                        </div>
                      </div>
                      <span className="card-pill-tag">Scan Customer QR at Doorstep</span>
                    </div>
                  ))}
                </div>
              )}

              {waitingPickupDeliveries.length > 0 && (
                <div className="admin-list-section" style={{ marginTop: 'var(--space-md)' }}>
                  <h3 className="tip-row-card__title">
                    Waiting at Pharmacy ({waitingPickupDeliveries.length})
                  </h3>
                  <div className="admin-item-list">
                    {waitingPickupDeliveries.map((del) => (
                      <div key={del.id} className="cart-item-row">
                        <div>
                          <div className="admin-item-row__title">
                            <span className="tip-row-card__title">{del.orderNumber}</span>
                            <span className="card-pill-tag">{del.orderStatus}</span>
                          </div>
                          <div className="tip-row-card__desc">
                            {del.customerName} ({del.customerPhone}) &bull;{' '}
                            <strong>₹{Number(del.totalInr).toFixed(2)}</strong> ({del.paymentStatus}
                            )
                          </div>
                          <div className="benefit-card__desc">
                            {del.addressLine} ({del.distanceKm} km)
                          </div>
                        </div>
                        <span className="card-pill-tag">Scan Pickup QR at Store</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {completedDeliveries.length > 0 && (
                <p className="benefit-card__desc">
                  Recently completed deliveries: <strong>{completedDeliveries.length}</strong>
                </p>
              )}

              {deliveriesHasMore && (
                <div className="products-view-more-wrap" style={{ marginTop: 'var(--space-sm)' }}>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={loadingMoreDeliveries}
                    onClick={handleLoadMoreDeliveries}
                  >
                    {loadingMoreDeliveries ? 'Loading...' : 'Load More'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <aside className="card account-sidebar">
            <h2 className="auth-card__title">How Delivery &amp; QR Scan Works</h2>
            <div className="tips-list">
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">1. Pick Up Order (Out for Delivery)</div>
                  <div className="tip-row-card__desc">
                    Either an Admin assigns the order to you or you scan the{' '}
                    <strong>Pickup QR</strong> at the pharmacy counter &mdash; both put{' '}
                    <code>MED-...</code> into your bag as Out for Delivery.
                  </div>
                </div>
              </div>
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">2. Customer QR Completes Order</div>
                  <div className="tip-row-card__desc">
                    Only the customer receives the verification QR image. Scan the customer&apos;s
                    QR at delivery to mark <code>MED-...</code> as Done immediately.
                  </div>
                </div>
              </div>
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">3. Doctor &amp; Diagnostic Bookings</div>
                  <div className="tip-row-card__desc">
                    Scan <code>DOC-...</code>, <code>LAB-...</code>, <code>PHY-...</code>, or{' '}
                    <code>VAC-...</code> customer QR passes to mark clinic or home visits Done.
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
