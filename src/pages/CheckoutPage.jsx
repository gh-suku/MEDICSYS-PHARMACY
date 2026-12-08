import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Home,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  Wallet,
} from 'lucide-react';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { AppLink } from '../router/RouterContext';
import { submitCheckoutOrder } from '../services/catalogApi';

const DISTANCE_PRESETS = [1, 2, 3, 4, 5];

/**
 * 1mg-inspired Simplified Storefront Checkout Page (/checkout).
 * Keeps the screen calm and uncluttered:
 * 1. Delivery mode: Store Pickup (₹0) vs Satanpur Home Delivery (₹20/km, max 5 km)
 * 2. Contact details (auto-collapsed summary when logged in) + optional extras toggle
 * 3. Payment method: UPI / Razorpay (Mock) or Offline (Counter / Cash on Delivery)
 * Right sticky Bill Summary card with MRP savings & single Pay / Place Order CTA.
 */
export function CheckoutPage({
  cartItems,
  currentUser,
  onUpdateQty,
  onClearCart,
}) {
  const [customerName, setCustomerName] = useState(currentUser?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(currentUser?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(currentUser?.email || '');
  const [editingContact, setEditingContact] = useState(
    () => !(currentUser?.fullName && currentUser?.phone)
  );
  const [showOptionalExtras, setShowOptionalExtras] = useState(false);

  const [fulfillmentType, setFulfillmentType] = useState('pickup'); // 'pickup' | 'delivery'
  const [villageName, setVillageName] = useState(DELIVERY_CONFIG.allowedVillage);
  const [addressLine, setAddressLine] = useState(currentUser?.addressLine || '');
  const [landmark, setLandmark] = useState('');
  const [distanceInput, setDistanceInput] = useState('2');
  const [notes, setNotes] = useState('');

  const [paymentMethod, setPaymentMethod] = useState('upi_razorpay_mock'); // 'upi_razorpay_mock' | 'offline'
  const [razorpayModalOpen, setRazorpayModalOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [completedOrder, setCompletedOrder] = useState(null);

  useEffect(() => {
    if (currentUser) {
      setCustomerName((prev) => prev || currentUser.fullName || '');
      setCustomerPhone((prev) => prev || currentUser.phone || '');
      setCustomerEmail((prev) => prev || currentUser.email || '');
      setAddressLine((prev) => prev || currentUser.addressLine || '');
      if (currentUser.fullName && currentUser.phone) {
        setEditingContact(false);
      }
    }
  }, [currentUser]);

  const subtotal = cartItems.reduce(
    (sum, item) => sum + Number(item.price || 0) * item.quantity,
    0
  );
  const totalMrp = cartItems.reduce(
    (sum, item) => sum + Number(item.mrp ?? item.price ?? 0) * item.quantity,
    0
  );
  const totalSavings = Math.max(0, Math.round((totalMrp - subtotal) * 100) / 100);
  const totalUnits = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const isDelivery = fulfillmentType === 'delivery';
  const cleanVillage = villageName.trim().toLowerCase();
  const isVillageSatanpur = cleanVillage === DELIVERY_CONFIG.allowedVillage.toLowerCase();

  const parsedDistance = Number(distanceInput);
  const distanceValidPositive = Number.isFinite(parsedDistance) && parsedDistance > 0;
  const distanceExceedsMax =
    Number.isFinite(parsedDistance) && parsedDistance > DELIVERY_CONFIG.maxDistanceKm;

  const deliveryFee =
    isDelivery && isVillageSatanpur && distanceValidPositive && !distanceExceedsMax
      ? Math.round(parsedDistance * DELIVERY_CONFIG.ratePerKmInr * 100) / 100
      : 0;

  const grandTotal = Math.round((subtotal + deliveryFee) * 100) / 100;

  const deliveryValidationError = isDelivery
    ? !isVillageSatanpur
      ? `Home delivery is available exclusively for ${DELIVERY_CONFIG.allowedVillage} village. Choose Pickup from Store for other locations.`
      : !distanceValidPositive
        ? 'Enter a valid distance between 0.1 km and 5 km from our Satanpur store.'
        : distanceExceedsMax
          ? `Delivery is limited to ${DELIVERY_CONFIG.maxDistanceKm} km from our ${DELIVERY_CONFIG.allowedVillage} store. Select Pickup from Store instead.`
          : ''
    : '';

  const placeOrder = async ({ mockPaymentConfirmed = false } = {}) => {
    setErrorMsg('');
    if (deliveryValidationError) {
      setErrorMsg(deliveryValidationError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitCheckoutOrder({
        customerName,
        customerPhone,
        customerEmail,
        fulfillmentType,
        paymentMethod,
        villageName: isDelivery ? villageName : DELIVERY_CONFIG.allowedVillage,
        addressLine: isDelivery ? addressLine : '',
        landmark: isDelivery ? landmark : '',
        distanceKm: isDelivery ? Number(parsedDistance.toFixed(2)) : 0,
        notes,
        mockPaymentConfirmed,
        items: cartItems.map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category || item.categoryName || '',
          price: Number(item.price || 0),
          quantity: item.quantity,
        })),
      });

      setRazorpayModalOpen(false);
      setCompletedOrder(res);
      onClearCart?.();
    } catch (err) {
      setRazorpayModalOpen(false);
      if (!customerName.trim() || !customerPhone.trim()) {
        setEditingContact(true);
      }
      setErrorMsg(err.message || 'Unable to place your order. Please verify your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (deliveryValidationError) {
      setErrorMsg(deliveryValidationError);
      return;
    }

    if (!customerName.trim() || !customerPhone.trim()) {
      setEditingContact(true);
      setErrorMsg('Please enter your name and 10-digit mobile number.');
      return;
    }

    if (paymentMethod === 'upi_razorpay_mock') {
      setRazorpayModalOpen(true);
      return;
    }

    await placeOrder({ mockPaymentConfirmed: false });
  };

  if (completedOrder?.order) {
    const order = completedOrder.order;
    return (
      <section className="section page-hero-surface checkout-page-section">
        <div className="container">
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">
              <CheckCircle2 size={15} aria-hidden="true" />
              Order Confirmed
            </span>

            <h1 className="page-title">
              Thank You, <span className="text-accent">{order.customerName}</span>
            </h1>

            <p className="section-subtitle">
              Order <strong>{order.orderNumber}</strong> is confirmed for{' '}
              <strong>
                {order.fulfillmentType === 'pickup'
                  ? 'Pickup from Store (Satanpur)'
                  : `Satanpur Home Delivery (${order.distanceKm} km)`}
              </strong>
              .
            </p>

            {completedOrder.notice && (
              <div className="demo-notice">{completedOrder.notice}</div>
            )}

            <div className="checkout-receipt-grid">
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">Fulfillment</div>
                  <div className="tip-row-card__desc">{order.addressLine}</div>
                  {order.landmark && (
                    <div className="tip-row-card__desc">Landmark: {order.landmark}</div>
                  )}
                </div>
                <span className="card-pill-tag">
                  {order.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}
                </span>
              </div>

              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">Payment</div>
                  <div className="tip-row-card__desc">
                    {order.paymentMethod === 'upi_razorpay_mock'
                      ? `UPI / Razorpay (Mock Paid • Ref: ${order.paymentReference})`
                      : order.fulfillmentType === 'pickup'
                        ? 'Offline — Pay at Store Counter'
                        : 'Offline — Pay on Delivery'}
                  </div>
                </div>
                <span className="card-pill-tag">{order.paymentStatus}</span>
              </div>
            </div>

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">Items Total</span>
                <span>₹{Number(order.subtotalInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">
                  Delivery Fee{' '}
                  {order.fulfillmentType === 'delivery'
                    ? `(${order.distanceKm} km × ₹${DELIVERY_CONFIG.ratePerKmInr}/km)`
                    : '(Store Pickup)'}
                </span>
                <span>
                  {Number(order.deliveryFeeInr) === 0
                    ? 'FREE'
                    : `₹${Number(order.deliveryFeeInr).toFixed(2)}`}
                </span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>To Pay / Paid</strong>
                <strong>₹{Number(order.totalInr).toFixed(2)}</strong>
              </div>
            </div>

            <div className="hero-cta-group">
              <AppLink to="/" className="btn btn--primary">
                <Home size={16} aria-hidden="true" />
                <span>Back to Homepage</span>
              </AppLink>
              <AppLink to="/products" className="btn btn--secondary">
                <span>Browse More Products</span>
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (cartItems.length === 0) {
    return (
      <section className="section page-hero-surface checkout-page-section">
        <div className="container">
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">
              <ShoppingBag size={15} aria-hidden="true" />
              Cart &amp; Checkout
            </span>
            <h1 className="page-title">
              Your Cart is <span className="text-accent">Empty</span>
            </h1>
            <p className="section-subtitle">
              Add medicines or health essentials from our catalog to complete your order.
            </p>
            <div>
              <AppLink to="/products" className="btn btn--primary">
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Browse Medicines &amp; Products</span>
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section page-hero-surface checkout-page-section">
      <div className="container">
        <div className="checkout-topbar">
          <div className="checkout-topbar__left">
            <AppLink to="/products" className="btn btn--secondary btn--sm">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Continue Shopping</span>
            </AppLink>
            <div className="checkout-topbar__title-wrap">
              <h1 className="checkout-page-title">Checkout</h1>
              <span className="card-pill-tag">
                {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
              </span>
            </div>
          </div>

          <div className="checkout-topbar__trust">
            <ShieldCheck size={16} className="text-primary-brand" aria-hidden="true" />
            <span>100% Genuine &bull; Satanpur Pharmacy</span>
          </div>
        </div>

        <form className="checkout-layout" onSubmit={handleCheckoutSubmit}>
          <div className="checkout-main-col">
            {errorMsg && (
              <div className="auth-error-box" role="alert">
                <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Step 1: Delivery or Pickup */}
            <div className="card checkout-step-card">
              <div className="checkout-step-head">
                <span className="checkout-step-num">1</span>
                <div>
                  <h2 className="auth-card__title">Delivery or Store Pickup</h2>
                  <p className="benefit-card__desc">
                    Free pickup at {DELIVERY_CONFIG.storeAddress}, or Satanpur home delivery.
                  </p>
                </div>
              </div>

              <div className="checkout-option-grid">
                <button
                  type="button"
                  className={`checkout-option-card ${
                    fulfillmentType === 'pickup' ? 'checkout-option-card--active' : ''
                  }`}
                  onClick={() => {
                    setFulfillmentType('pickup');
                    setErrorMsg('');
                  }}
                >
                  <div className="checkout-option-card__top">
                    <span className="icon-circle">
                      <Store size={18} aria-hidden="true" />
                    </span>
                    <span className="card-pill-tag">FREE</span>
                  </div>
                  <div className="tip-row-card__title">Pickup from Store</div>
                  <p className="benefit-card__desc">Satanpur Pharmacy counter</p>
                </button>

                <button
                  type="button"
                  className={`checkout-option-card ${
                    fulfillmentType === 'delivery' ? 'checkout-option-card--active' : ''
                  }`}
                  onClick={() => {
                    setFulfillmentType('delivery');
                    setErrorMsg('');
                  }}
                >
                  <div className="checkout-option-card__top">
                    <span className="icon-circle">
                      <Home size={18} aria-hidden="true" />
                    </span>
                    <span className="card-pill-tag">₹{DELIVERY_CONFIG.ratePerKmInr}/km</span>
                  </div>
                  <div className="tip-row-card__title">Delivery at Home</div>
                  <p className="benefit-card__desc">
                    {DELIVERY_CONFIG.allowedVillage} only (max {DELIVERY_CONFIG.maxDistanceKm} km)
                  </p>
                </button>
              </div>

              {isDelivery && (
                <div className="checkout-delivery-box">
                  <div className="checkout-distance-header">
                    <span className="field-label">
                      Distance from Store ({DELIVERY_CONFIG.allowedVillage} • ₹
                      {DELIVERY_CONFIG.ratePerKmInr}/km)
                    </span>
                  </div>

                  <div className="checkout-distance-pills" role="group" aria-label="Quick distance">
                    {DISTANCE_PRESETS.map((km) => (
                      <button
                        key={km}
                        type="button"
                        className={`policy-pill-link ${
                          Number(distanceInput) === km ? 'policy-pill-link--active' : ''
                        }`}
                        onClick={() => setDistanceInput(String(km))}
                      >
                        {km} km (₹{km * DELIVERY_CONFIG.ratePerKmInr})
                      </button>
                    ))}
                  </div>

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">Village (Satanpur Only)</span>
                      <input
                        type="text"
                        className="form-input"
                        value={villageName}
                        onChange={(e) => setVillageName(e.target.value)}
                        placeholder="Satanpur"
                        required
                      />
                    </label>

                    <label className="field-group">
                      <span className="field-label">Exact Distance (km)</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        className="form-input"
                        value={distanceInput}
                        onChange={(e) => setDistanceInput(e.target.value)}
                        placeholder="e.g. 2"
                        required
                      />
                    </label>
                  </div>

                  {deliveryValidationError && (
                    <div className="auth-error-box" role="alert">
                      <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
                      <span>{deliveryValidationError}</span>
                    </div>
                  )}

                  <label className="field-group">
                    <span className="field-label">House / Ward Address in Satanpur</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="House No., Ward / Tola, Satanpur, Samastipur"
                      minLength={5}
                      value={addressLine}
                      onChange={(e) => setAddressLine(e.target.value)}
                      required={isDelivery}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Step 2: Patient / Contact Details */}
            <div className="card checkout-step-card">
              <div className="auth-row-between">
                <div className="checkout-step-head">
                  <span className="checkout-step-num">2</span>
                  <div>
                    <h2 className="auth-card__title">Contact Details</h2>
                    {!editingContact && customerName && customerPhone && (
                      <p className="benefit-card__desc">
                        {customerName} &bull; {customerPhone}
                      </p>
                    )}
                  </div>
                </div>

                {customerName && customerPhone && (
                  <button
                    type="button"
                    className="auth-link-btn"
                    onClick={() => setEditingContact((v) => !v)}
                  >
                    {editingContact ? 'Done' : 'Edit'}
                  </button>
                )}
              </div>

              {editingContact && (
                <div className="auth-two-col">
                  <label className="field-group">
                    <span className="field-label">Full Name</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Enter your name"
                      minLength={2}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      required
                    />
                  </label>

                  <label className="field-group">
                    <span className="field-label">Mobile Number</span>
                    <input
                      type="tel"
                      className="form-input"
                      placeholder="+91 98XXXXXXXX"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      required
                    />
                  </label>
                </div>
              )}

              <button
                type="button"
                className="checkout-optional-toggle"
                onClick={() => setShowOptionalExtras((prev) => !prev)}
                aria-expanded={showOptionalExtras}
              >
                <span>
                  {showOptionalExtras
                    ? 'Hide optional landmark, email & note'
                    : '+ Add landmark, email or delivery note (optional)'}
                </span>
                {showOptionalExtras ? (
                  <ChevronUp size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
              </button>

              {showOptionalExtras && (
                <div className="auth-form">
                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">Email (Optional)</span>
                      <input
                        type="email"
                        className="form-input"
                        placeholder="you@example.com"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                      />
                    </label>

                    {isDelivery && (
                      <label className="field-group">
                        <span className="field-label">Landmark (Optional)</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Near Temple / School / Chowk"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                        />
                      </label>
                    )}
                  </div>

                  <label className="field-group">
                    <span className="field-label">Pharmacist / Delivery Note (Optional)</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Any timing or pharmacist instruction"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Step 3: Payment Option */}
            <div className="card checkout-step-card">
              <div className="checkout-step-head">
                <span className="checkout-step-num">3</span>
                <div>
                  <h2 className="auth-card__title">Payment Method</h2>
                </div>
              </div>

              <div className="checkout-pay-list">
                <button
                  type="button"
                  className={`checkout-pay-row ${
                    paymentMethod === 'upi_razorpay_mock' ? 'checkout-pay-row--active' : ''
                  }`}
                  onClick={() => setPaymentMethod('upi_razorpay_mock')}
                >
                  <div className="checkout-pay-row__left">
                    <span className="icon-circle">
                      <Smartphone size={17} aria-hidden="true" />
                    </span>
                    <div>
                      <div className="tip-row-card__title">UPI / Razorpay</div>
                      <div className="tip-row-card__desc">GPay, PhonePe, Paytm, or UPI ID</div>
                    </div>
                  </div>
                  <span className="admin-badge-dummy">Mock Razorpay</span>
                </button>

                <button
                  type="button"
                  className={`checkout-pay-row ${
                    paymentMethod === 'offline' ? 'checkout-pay-row--active' : ''
                  }`}
                  onClick={() => setPaymentMethod('offline')}
                >
                  <div className="checkout-pay-row__left">
                    <span className="icon-circle">
                      <Wallet size={17} aria-hidden="true" />
                    </span>
                    <div>
                      <div className="tip-row-card__title">
                        {isDelivery ? 'Pay on Delivery' : 'Pay at Store'}
                      </div>
                      <div className="tip-row-card__desc">
                        {isDelivery
                          ? 'Cash or UPI at your doorstep'
                          : 'Cash or UPI at Satanpur store counter'}
                      </div>
                    </div>
                  </div>
                  <span className="card-pill-tag">Offline</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: 1mg-style Sticky Order & Bill Summary */}
          <aside className="card account-sidebar checkout-summary-sidebar">
            <div className="auth-row-between">
              <h2 className="auth-card__title">Bill Summary</h2>
              <span className="benefit-card__desc">
                {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
              </span>
            </div>

            <div className="checkout-items-list">
              {cartItems.map((item) => {
                const unitPrice = Number(item.price || 0);
                const unitMrp = Number(item.mrp ?? unitPrice);
                const lineTotal = unitPrice * item.quantity;
                return (
                  <div key={item.id} className="checkout-item-compact">
                    <div className="checkout-item-compact__info">
                      {item.imageUrl && (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="cart-item-thumb"
                        />
                      )}
                      <div className="checkout-item-compact__text">
                        <div className="tip-row-card__title">{item.name}</div>
                        <div className="tip-row-card__desc">
                          <strong>₹{lineTotal.toFixed(0)}</strong>
                          {unitMrp > unitPrice && (
                            <span className="checkout-mrp-strike">
                              ₹{(unitMrp * item.quantity).toFixed(0)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="sku-card__stepper" aria-label={`Quantity of ${item.name}`}>
                      <button
                        type="button"
                        className="sku-card__step-btn"
                        onClick={() => onUpdateQty(item.id, -1)}
                        aria-label={`Decrease ${item.name}`}
                      >
                        <Minus size={12} aria-hidden="true" />
                      </button>
                      <span className="sku-card__step-val">{item.quantity}</span>
                      <button
                        type="button"
                        className="sku-card__step-btn"
                        onClick={() => onUpdateQty(item.id, 1)}
                        aria-label={`Increase ${item.name}`}
                      >
                        <Plus size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalSavings > 0 && (
              <div className="checkout-savings-banner">
                <Tag size={15} className="text-primary-brand" aria-hidden="true" />
                <span>
                  You save <strong>₹{totalSavings.toFixed(0)}</strong> on this order
                </span>
              </div>
            )}

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">Item Total</span>
                <span>₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">
                  Delivery Fee
                  {isDelivery && distanceValidPositive && !distanceExceedsMax
                    ? ` (${parsedDistance} km)`
                    : ''}
                </span>
                <span className={deliveryFee === 0 ? 'checkout-free-text' : ''}>
                  {deliveryFee === 0 ? 'FREE (₹0.00)' : `₹${deliveryFee.toFixed(2)}`}
                </span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>To Pay</strong>
                <strong>₹{grandTotal.toFixed(2)}</strong>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn--accent"
              style={{ width: '100%' }}
              disabled={submitting || Boolean(deliveryValidationError)}
            >
              <span>
                {submitting
                  ? 'Placing Order...'
                  : paymentMethod === 'upi_razorpay_mock'
                    ? `Proceed to Pay ₹${grandTotal.toFixed(2)}`
                    : `Place Order (₹${grandTotal.toFixed(2)})`}
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </aside>
        </form>
      </div>

      {razorpayModalOpen && (
        <div
          className="overlay-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Razorpay UPI Mock Payment"
        >
          <div className="modal-panel">
            <div className="modal-header">
              <h3 className="modal-title">Razorpay UPI (Mock Checkout)</h3>
              <span className="admin-badge-dummy">Mock Gateway</span>
            </div>

            <div className="demo-notice">
              Simulated Razorpay UPI sheet for previewing online checkout. No real money is
              charged.
            </div>

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">Merchant</span>
                <strong>Medicsys Pharmacy (Satanpur)</strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Mock UPI Handle</span>
                <code>medicsys@razorpay.mock</code>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>Amount to Pay</strong>
                <strong>₹{grandTotal.toFixed(2)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 'var(--space-sm)', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setRazorpayModalOpen(false)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--accent"
                style={{ flex: 1 }}
                disabled={submitting}
                onClick={() => placeOrder({ mockPaymentConfirmed: true })}
              >
                <CreditCard size={16} aria-hidden="true" />
                <span>{submitting ? 'Confirming...' : 'Simulate UPI Payment Success'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
