import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Home,
  MapPin,
  ShoppingBag,
  Smartphone,
  Store,
  Wallet,
} from 'lucide-react';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { AppLink } from '../router/RouterContext';
import { submitCheckoutOrder } from '../services/catalogApi';

const DISTANCE_PRESETS = [1, 2, 3, 4, 5];

/**
 * Dedicated Storefront Checkout Page (/checkout).
 * Supports:
 * - Option 1: Pickup from Store (Satanpur Pharmacy, ₹0 delivery)
 * - Option 2: Delivery at Home (Satanpur village ONLY, ₹20/km, max 5 km)
 * Payment options: UPI / Razorpay (Mock Preview) or Offline (Pay at Store / Cash on Delivery).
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
    }
  }, [currentUser]);

  const subtotal = cartItems.reduce(
    (sum, item) => sum + Number(item.price || 0) * item.quantity,
    0
  );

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
      ? `Home delivery is available exclusively for ${DELIVERY_CONFIG.allowedVillage} village. Please choose Pickup from Store for other villages.`
      : !distanceValidPositive
        ? 'Please enter a valid distance between 0.1 km and 5 km from our Satanpur store.'
        : distanceExceedsMax
          ? `We do not provide delivery for more than ${DELIVERY_CONFIG.maxDistanceKm} km from our ${DELIVERY_CONFIG.allowedVillage} store right now. Please select Pickup from Store.`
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

    if (paymentMethod === 'upi_razorpay_mock') {
      setRazorpayModalOpen(true);
      return;
    }

    await placeOrder({ mockPaymentConfirmed: false });
  };

  if (completedOrder?.order) {
    const order = completedOrder.order;
    return (
      <section className="section page-hero-surface">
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
              Order <strong>{order.orderNumber}</strong> has been placed via{' '}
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
                <span className="benefit-card__desc">Items Subtotal</span>
                <span>₹{Number(order.subtotalInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">
                  Delivery Fee{' '}
                  {order.fulfillmentType === 'delivery'
                    ? `(${order.distanceKm} km × ₹${DELIVERY_CONFIG.ratePerKmInr}/km)`
                    : '(Store Pickup)'}
                </span>
                <span>₹{Number(order.deliveryFeeInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>Grand Total</strong>
                <strong>₹{Number(order.totalInr).toFixed(2)}</strong>
              </div>
            </div>

            <div className="hero-cta-group">
              <AppLink to="/" className="btn btn--primary">
                <Home size={16} aria-hidden="true" />
                <span>Back to Homepage</span>
              </AppLink>
              <AppLink to="/#products" className="btn btn--secondary">
                <span>Browse More Categories</span>
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (cartItems.length === 0) {
    return (
      <section className="section page-hero-surface">
        <div className="container">
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">
              <ShoppingBag size={15} aria-hidden="true" />
              Checkout
            </span>
            <h1 className="page-title">
              Your Cart is <span className="text-accent">Empty</span>
            </h1>
            <p className="section-subtitle">
              Add medicines or wellness products from any category before proceeding to checkout.
            </p>
            <div>
              <AppLink to="/#products" className="btn btn--primary">
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Browse Product Categories</span>
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section page-hero-surface">
      <div className="container">
        <div className="section-header">
          <span className="eyebrow-badge">
            <MapPin size={15} aria-hidden="true" />
            Satanpur Pharmacy Checkout
          </span>
          <h1 className="page-title">
            Complete Your <span className="text-accent">Order</span>
          </h1>
          <p className="section-subtitle">
            Choose Store Pickup (₹0) or Home Delivery exclusively in{' '}
            <strong>{DELIVERY_CONFIG.allowedVillage}</strong> village (₹
            {DELIVERY_CONFIG.ratePerKmInr}/km, up to {DELIVERY_CONFIG.maxDistanceKm} km).
          </p>
        </div>

        <div className="checkout-layout">
          <form className="card auth-card" onSubmit={handleCheckoutSubmit}>
            {errorMsg && (
              <div className="auth-error-box" role="alert">
                <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="auth-form">
              <h2 className="auth-card__title">1. Contact Details</h2>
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

              <label className="field-group">
                <span className="field-label">Email Address (Optional)</span>
                <input
                  type="email"
                  className="form-input"
                  placeholder="you@example.com"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                />
              </label>
            </div>

            <div className="auth-form">
              <h2 className="auth-card__title">2. Pickup or Home Delivery</h2>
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
                    <span className="card-pill-tag">₹0 Fee</span>
                  </div>
                  <div className="tip-row-card__title">Pickup from Store</div>
                  <p className="benefit-card__desc">
                    Collect directly at {DELIVERY_CONFIG.storeAddress}.
                  </p>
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
                    <span className="card-pill-tag">
                      ₹{DELIVERY_CONFIG.ratePerKmInr}/km &bull; Max {DELIVERY_CONFIG.maxDistanceKm} km
                    </span>
                  </div>
                  <div className="tip-row-card__title">Delivery at Home</div>
                  <p className="benefit-card__desc">
                    Exclusively for {DELIVERY_CONFIG.allowedVillage} village within{' '}
                    {DELIVERY_CONFIG.maxDistanceKm} km.
                  </p>
                </button>
              </div>

              {isDelivery && (
                <div className="checkout-delivery-box">
                  <div className="demo-notice">
                    <strong>Satanpur Village Delivery Policy:</strong> Delivery is strictly
                    limited to <strong>{DELIVERY_CONFIG.allowedVillage}</strong> village within{' '}
                    <strong>{DELIVERY_CONFIG.maxDistanceKm} km</strong> at{' '}
                    <strong>₹{DELIVERY_CONFIG.ratePerKmInr} per km</strong>.
                  </div>

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">Village (Only Satanpur Supported)</span>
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
                      <span className="field-label">
                        Distance from Store (km, max {DELIVERY_CONFIG.maxDistanceKm} km)
                      </span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        className="form-input"
                        value={distanceInput}
                        onChange={(e) => setDistanceInput(e.target.value)}
                        placeholder="e.g. 2.5"
                        required
                      />
                    </label>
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

                  {deliveryValidationError && (
                    <div className="auth-error-box" role="alert">
                      <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
                      <span>{deliveryValidationError}</span>
                    </div>
                  )}

                  <label className="field-group">
                    <span className="field-label">Full Address in Satanpur</span>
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
                </div>
              )}
            </div>

            <div className="auth-form">
              <h2 className="auth-card__title">3. Payment Option</h2>
              <div className="checkout-option-grid">
                <button
                  type="button"
                  className={`checkout-option-card ${
                    paymentMethod === 'upi_razorpay_mock' ? 'checkout-option-card--active' : ''
                  }`}
                  onClick={() => setPaymentMethod('upi_razorpay_mock')}
                >
                  <div className="checkout-option-card__top">
                    <span className="icon-circle">
                      <Smartphone size={18} aria-hidden="true" />
                    </span>
                    <span className="admin-badge-dummy">Mock Razorpay</span>
                  </div>
                  <div className="tip-row-card__title">UPI / Razorpay</div>
                  <p className="benefit-card__desc">
                    Pay with GPay, PhonePe, Paytm, or UPI ID (simulated mock gateway for now).
                  </p>
                </button>

                <button
                  type="button"
                  className={`checkout-option-card ${
                    paymentMethod === 'offline' ? 'checkout-option-card--active' : ''
                  }`}
                  onClick={() => setPaymentMethod('offline')}
                >
                  <div className="checkout-option-card__top">
                    <span className="icon-circle">
                      <Wallet size={18} aria-hidden="true" />
                    </span>
                    <span className="card-pill-tag">Offline</span>
                  </div>
                  <div className="tip-row-card__title">Offline Payment</div>
                  <p className="benefit-card__desc">
                    {isDelivery
                      ? 'Pay cash or UPI directly to the delivery partner at your doorstep.'
                      : 'Pay cash or UPI at the Medicsys Satanpur store counter when picking up.'}
                  </p>
                </button>
              </div>
            </div>

            <label className="field-group">
              <span className="field-label">Order Note (Optional)</span>
              <input
                type="text"
                className="form-input"
                placeholder="Any delivery timing or pharmacist instruction"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>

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
                    ? `Pay ₹${grandTotal.toFixed(2)} via Razorpay UPI (Mock)`
                    : `Place Offline Order (₹${grandTotal.toFixed(2)})`}
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>

          <aside className="card account-sidebar checkout-summary-sidebar">
            <h2 className="auth-card__title">Order Summary</h2>

            <div className="tips-list">
              {cartItems.map((item) => (
                <div key={item.id} className="cart-item-row">
                  <div>
                    <div className="tip-row-card__title">{item.name}</div>
                    <div className="tip-row-card__desc">
                      ₹{Number(item.price || 0).toFixed(2)} × {item.quantity}
                    </div>
                  </div>
                  <div className="qty-controls">
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => onUpdateQty(item.id, -1)}
                      aria-label={`Decrease ${item.name}`}
                    >
                      -
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => onUpdateQty(item.id, 1)}
                      aria-label={`Increase ${item.name}`}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">Items Subtotal</span>
                <span>₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">
                  Delivery Fee{' '}
                  {isDelivery && distanceValidPositive && !distanceExceedsMax
                    ? `(${parsedDistance} km × ₹${DELIVERY_CONFIG.ratePerKmInr})`
                    : ''}
                </span>
                <span>₹{deliveryFee.toFixed(2)}</span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>Total Payable</strong>
                <strong>₹{grandTotal.toFixed(2)}</strong>
              </div>
            </div>

            <AppLink to="/#products" className="btn btn--secondary btn--sm">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Add More Products</span>
            </AppLink>
          </aside>
        </div>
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
