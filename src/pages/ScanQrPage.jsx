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
import { QrPassCard } from '../components/QrPassCard';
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

  const [recordType, setRecordType] = useState('auto');
  const [customerName, setCustomerName] = useState('');
  const [refNumber, setRefNumber] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [qrStage, setQrStage] = useState('auto');

  const [loading, setLoading] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [record, setRecord] = useState(null);

  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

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

  const loadDeliveryDesk = useCallback(async () => {
    setAuthState('checking');
    setAuthMessage('');
    try {
      const res = await fetchQrDeliveries();
      setActor(res?.actor || null);
      setDeliveries(Array.isArray(res?.deliveries) ? res.deliveries : []);
      setAuthState('authorized');
    } catch (err) {
      setDeliveries([]);
      setActor(null);
      if (err.status === 401 || err.status === 403) {
        setAuthState('denied');
        setAuthMessage(
          err.message ||
            'Only authorized delivery staff accounts can access the Delivery & QR Desk.'
        );
      } else {
        setAuthState('authorized');
        setErrorMsg(err.message || 'Unable to load pending deliveries.');
      }
    }
  }, []);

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
      if (res.record?.type === 'order') {
        const resolvedStage =
          res.record.qrStage || (stage && stage !== 'auto' ? stage : 'delivery');
        setQrStage(resolvedStage);
      }
      if (res.record?.isDone) {
        setStatusMsg('This QR verification pass is already marked as Done / Completed.');
      } else if (res.record?.isOutForDelivery && res.record?.qrStage === 'dispatch') {
        setStatusMsg(
          'This delivery order is already Out for Delivery. Scan the Customer QR upon handover to mark Done.'
        );
      }
    } catch (err) {
      setRecord(null);
      setErrorMsg(err.message || 'Could not find a matching QR pass.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authState !== 'authorized') return;
    const params = new URLSearchParams(search || '');
    const id = params.get('id') || '';
    const name = params.get('name') || '';
    const type = params.get('type') || 'auto';
    const token = params.get('token') || '';
    const stage = params.get('stage') || 'auto';
    if (id || name) {
      setRecordType(type);
      setCustomerName(name);
      setRefNumber(id);
      setQrToken(token);
      setQrStage(stage);
      if (id && name) {
        runLookup({ type, name, id, token, stage });
      }
    }
  }, [search, authState, runLookup]);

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
      setQrToken(parsed.token || '');
      setQrStage(parsed.stage || 'auto');
      await runLookup(parsed);
    },
    [runLookup, stopCamera]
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
      token: qrToken,
      stage: qrStage,
    });
  };

  const handleMarkAsDone = async () => {
    if (!record) return;
    setErrorMsg('');
    setStatusMsg('');
    setCompleting(true);
    const activeStage =
      record.type === 'order' ? (qrStage === 'dispatch' ? 'dispatch' : 'delivery') : '';
    const activeToken =
      activeStage === 'dispatch'
        ? record.dispatchQrToken || qrToken
        : record.qrToken || qrToken;
    try {
      const res = await completeQrVerification({
        type: record.type,
        refNumber: record.refNumber,
        name: record.customerName,
        token: activeToken,
        stage: activeStage,
      });
      setRecord(res.record);
      if (res.qrStage === 'dispatch') {
        setStatusMsg(
          res.alreadyOutForDelivery
            ? `${res.record.typeLabel} ${res.record.refNumber} is already Out for Delivery. Scan the Customer's Handover QR upon delivery to finish.`
            : `${res.record.typeLabel} ${res.record.refNumber} is now marked OUT FOR DELIVERY! Scan the customer's QR on doorstep handover.`
        );
      } else {
        setStatusMsg(
          res.alreadyCompleted
            ? `${res.record.typeLabel} ${res.record.refNumber} was already marked as Done.`
            : `${res.record.typeLabel} ${res.record.refNumber} has been verified and marked as Done!`
        );
      }
      await loadDeliveryDesk();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to confirm QR completion.');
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

  const pendingDeliveries = deliveries.filter((d) => d.orderStatus !== 'completed' && d.orderStatus !== 'cancelled');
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
            Verify customer Name and Order/Booking ID or scan the QR pass to mark Home Deliveries,
            Doctor Consultancies, Lab Tests, Physiotherapy, and Vaccination appointments as Done.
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
                  <h2 className="auth-card__title">Open QR by Name &amp; ID</h2>
                  <p className="benefit-card__desc">
                    Works for Home Delivery orders (<code>MED-...</code>), Doctor Consultancy (
                    <code>DOC-...</code>), Lab Tests (<code>LAB-...</code>), Physiotherapy (
                    <code>PHY-...</code>), and Vaccination (<code>VAC-...</code>).
                  </p>
                </div>
                <span className="card-pill-tag">Verify &amp; Complete</span>
              </div>

              <form className="auth-form" onSubmit={handleLookupSubmit}>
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

                {(recordType === 'auto' || recordType === 'order') && (
                  <div className="checkout-distance-pills" role="group" aria-label="QR verification step">
                    {[
                      { id: 'auto', label: 'QR Step: Auto' },
                      { id: 'dispatch', label: '1. Dispatch QR (Out for Delivery)' },
                      { id: 'delivery', label: '2. Customer QR (Mark Done)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`policy-pill-link ${
                          qrStage === opt.id ? 'policy-pill-link--active' : ''
                        }`}
                        onClick={() => {
                          setQrStage(opt.id);
                          setQrToken('');
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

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
                  <button type="submit" className="btn btn--primary" disabled={loading}>
                    <Search size={16} aria-hidden="true" />
                    <span>{loading ? 'Opening QR...' : 'Open QR & Details'}</span>
                  </button>

                  {!cameraActive ? (
                    <button
                      type="button"
                      className="btn btn--secondary"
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
                      onChange={handleQrImageUpload}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </form>

              {cameraActive && (
                <div className="qr-scanner-frame">
                  <video ref={videoRef} className="qr-scanner-video" muted playsInline />
                  <p className="benefit-card__desc">
                    Point your camera at the Medicsys Delivery or Appointment QR code...
                  </p>
                </div>
              )}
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
                        : record.status.toUpperCase()}
                  </span>
                </div>

                {record.type === 'order' && !record.isDone && (
                  <div className="checkout-distance-pills" role="group" aria-label="Switch order QR pass">
                    <button
                      type="button"
                      className={`policy-pill-link ${
                        qrStage === 'dispatch' ? 'policy-pill-link--active' : ''
                      }`}
                      onClick={() => {
                        setQrStage('dispatch');
                        setQrToken(record.dispatchQrToken || '');
                      }}
                    >
                      1. Partner Dispatch QR (Out for Delivery)
                    </button>
                    <button
                      type="button"
                      className={`policy-pill-link ${
                        qrStage !== 'dispatch' ? 'policy-pill-link--active' : ''
                      }`}
                      onClick={() => {
                        setQrStage('delivery');
                        setQrToken(record.qrToken || '');
                      }}
                    >
                      2. Customer Handover QR (Mark Done)
                    </button>
                  </div>
                )}

                <div className="cart-summary-box">
                  <div className="auth-row-between">
                    <span className="benefit-card__desc">Details</span>
                    <strong>{record.summary}</strong>
                  </div>
                  <div className="auth-row-between">
                    <span className="benefit-card__desc">Phone</span>
                    <span>{record.customerPhone}</span>
                  </div>
                  <div className="auth-row-between">
                    <span className="benefit-card__desc">Payment</span>
                    <span>
                      {record.paymentMethod === 'razorpay' ? 'Razorpay' : 'Offline'} (
                      {record.paymentStatus}) &bull; <strong>₹{Number(record.totalInr).toFixed(2)}</strong>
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

                <QrPassCard
                  kind={record.type}
                  refNumber={record.refNumber}
                  customerName={record.customerName}
                  qrToken={
                    record.type === 'order' && qrStage === 'dispatch'
                      ? record.dispatchQrToken || record.qrToken
                      : record.qrToken
                  }
                  qrVerifyUrl={
                    record.type === 'order' && qrStage === 'dispatch'
                      ? record.dispatchQrVerifyUrl || record.qrVerifyUrl
                      : record.qrVerifyUrl
                  }
                  stage={record.type === 'order' && qrStage === 'dispatch' ? 'dispatch' : ''}
                  title={
                    record.isDone
                      ? 'Verified & Done QR Pass'
                      : record.type === 'order' && qrStage === 'dispatch'
                        ? 'Partner Dispatch QR Pass (Out for Delivery)'
                        : 'Customer Handover QR Pass (Mark Delivered)'
                  }
                  subtitle={
                    record.type === 'order' && qrStage === 'dispatch'
                      ? 'Delivery partner scans this QR when leaving pharmacy to mark order Out for Delivery.'
                      : 'Scan or confirm the customer QR pass upon delivery or visit completion to mark Done.'
                  }
                  showScanLink={false}
                />

                <div className="services-cta-group">
                  <button
                    type="button"
                    className="btn btn--accent"
                    disabled={
                      completing ||
                      record.isDone ||
                      (record.type === 'order' &&
                        qrStage === 'dispatch' &&
                        record.isOutForDelivery)
                    }
                    onClick={handleMarkAsDone}
                  >
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>
                      {record.isDone
                        ? 'Already Marked as Done'
                        : record.type === 'order' && qrStage === 'dispatch'
                          ? record.isOutForDelivery
                            ? 'Already Out for Delivery (Scan Customer QR Next)'
                            : completing
                              ? 'Marking Out for Delivery...'
                              : 'Scan & Confirm — Mark Out for Delivery'
                          : completing
                            ? 'Marking as Done...'
                            : 'Scan & Confirm — Mark as Done'}
                    </span>
                  </button>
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
                    Pending Deliveries ({pendingDeliveries.length})
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={loadDeliveryDesk}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Refresh</span>
                </button>
              </div>

              {pendingDeliveries.length === 0 ? (
                <p className="benefit-card__desc">
                  All assigned Satanpur Home Delivery orders are currently completed.
                </p>
              ) : (
                <div className="admin-item-list">
                  {pendingDeliveries.map((del) => (
                    <div key={del.id} className="cart-item-row">
                      <div>
                        <div className="admin-item-row__title">
                          <span className="tip-row-card__title">{del.orderNumber}</span>
                          <span className="card-pill-tag">{del.orderStatus}</span>
                          {del.assignedToMe && (
                            <span className="eyebrow-badge">Assigned to You</span>
                          )}
                        </div>
                        <div className="tip-row-card__desc">
                          {del.customerName} ({del.customerPhone}) &bull;{' '}
                          <strong>₹{Number(del.totalInr).toFixed(2)}</strong> ({del.paymentStatus})
                        </div>
                        <div className="benefit-card__desc">
                          {del.addressLine} ({del.distanceKm} km)
                        </div>
                      </div>
                      <div className="qty-controls">
                        {del.orderStatus !== 'out_for_delivery' && (
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={() => {
                              setRecordType('order');
                              setCustomerName(del.customerName);
                              setRefNumber(del.orderNumber);
                              setQrStage('dispatch');
                              setQrToken(del.dispatchQrToken || '');
                              runLookup({
                                type: 'order',
                                name: del.customerName,
                                id: del.orderNumber,
                                token: del.dispatchQrToken || '',
                                stage: 'dispatch',
                              });
                            }}
                          >
                            <Truck size={14} aria-hidden="true" />
                            <span>Dispatch QR</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={() => {
                            setRecordType('order');
                            setCustomerName(del.customerName);
                            setRefNumber(del.orderNumber);
                            setQrStage('delivery');
                            setQrToken(del.qrToken || '');
                            runLookup({
                              type: 'order',
                              name: del.customerName,
                              id: del.orderNumber,
                              token: del.qrToken || '',
                              stage: 'delivery',
                            });
                          }}
                        >
                          <QrCode size={14} aria-hidden="true" />
                          <span>Customer QR</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {completedDeliveries.length > 0 && (
                <p className="benefit-card__desc">
                  Recently completed deliveries: <strong>{completedDeliveries.length}</strong>
                </p>
              )}
            </div>
          </div>

          <aside className="card account-sidebar">
            <h2 className="auth-card__title">How QR Verification Works</h2>
            <div className="tips-list">
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">1. Home Delivery Orders (2-Step QR)</div>
                  <div className="tip-row-card__desc">
                    First scan the <strong>Partner Dispatch QR</strong> when leaving to mark{' '}
                    <code>MED-...</code> Out for Delivery; then scan the customer&apos;s QR pass at
                    their doorstep to mark Done.
                  </div>
                </div>
              </div>
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">2. Doctor Consultancy</div>
                  <div className="tip-row-card__desc">
                    Each booked doctor slot issues a <code>DOC-...</code> QR pass to mark the
                    consultation completed.
                  </div>
                </div>
              </div>
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">3. Lab Test Bookings</div>
                  <div className="tip-row-card__desc">
                    Booked lab tests issue a <code>LAB-...</code> QR pass to confirm sample
                    collection or lab visit completion.
                  </div>
                </div>
              </div>
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">4. Physiotherapy Bookings</div>
                  <div className="tip-row-card__desc">
                    Booked physiotherapy sessions issue a <code>PHY-...</code> QR pass to confirm
                    in-clinic therapy or Satanpur home visit completion.
                  </div>
                </div>
              </div>
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">5. Vaccination Bookings</div>
                  <div className="tip-row-card__desc">
                    Booked vaccination appointments issue a <code>VAC-...</code> QR pass to confirm
                    in-clinic immunization or Satanpur home visit completion.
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
