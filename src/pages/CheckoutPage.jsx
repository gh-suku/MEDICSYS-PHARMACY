import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Home,
  Mail,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  Wallet,
} from 'lucide-react';
import { QrPassCard } from '../components/QrPassCard';
import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { createRazorpayCheckoutOrder, submitCheckoutOrder } from '../services/catalogApi';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import { theme } from '../theme/theme';
import { trackEvent } from '../utils/analytics';
import { applySafeImageFallback } from '../utils/catalogCache';
import { loadCachedPlacedOrders, saveCachedPlacedOrder } from '../utils/localStoreCache';

const DISTANCE_PRESETS = [2, 5, 8, 10, 12, 15];
const DEFAULT_PRODUCT_THUMB = '/images/products/tablets-capsules.svg';

/**
 * 1mg-inspired Storefront Checkout Page (/checkout).
 */
export function CheckoutPage({
  cartItems,
  currentUser,
  paymentConfig,
  onUpdateQty,
  onClearCart,
}) {
  const { t } = useLanguage();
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

  const razorpayConfigured = paymentConfig?.razorpayConfigured !== false;
  const isRazorpayTestMode = paymentConfig?.razorpayMode === 'test';

  const [paymentMethod, setPaymentMethod] = useState('razorpay'); // 'razorpay' | 'offline'
  const [submitting, setSubmitting] = useState(false);
  const [submittingStep, setSubmittingStep] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [completedOrder, setCompletedOrder] = useState(null);
  const [cachedOrders, setCachedOrders] = useState([]);
  const summaryRef = useRef(null);

  useEffect(() => {
    setCachedOrders(loadCachedPlacedOrders());
  }, []);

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

  useEffect(() => {
    if (paymentConfig && !paymentConfig.razorpayConfigured && paymentMethod === 'razorpay') {
      setPaymentMethod('offline');
    }
  }, [paymentConfig, paymentMethod]);

  const beginCheckoutSentRef = useRef(false);

  const subtotal = cartItems.reduce(
    (sum, item) => sum + Number(item.price || 0) * item.quantity,
    0
  );

  useEffect(() => {
    if (beginCheckoutSentRef.current || cartItems.length === 0) return;
    beginCheckoutSentRef.current = true;
    trackEvent('begin_checkout', {
      currency: 'INR',
      value: Number(subtotal || 0),
      items: cartItems.map((item) => ({
        item_id: item.id,
        item_name: item.name,
        quantity: item.quantity,
        price: Number(item.price || 0),
      })),
    });
  }, [cartItems, subtotal]);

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
      ? calculateDeliveryFeeInr(parsedDistance)
      : 0;

  const grandTotal = Math.round((subtotal + deliveryFee) * 100) / 100;

  const deliveryValidationError = isDelivery
    ? !isVillageSatanpur
      ? t('checkout.errVillage', { village: DELIVERY_CONFIG.allowedVillage })
      : !distanceValidPositive
        ? t('checkout.errDistInvalid', { maxKm: DELIVERY_CONFIG.maxDistanceKm })
        : distanceExceedsMax
          ? t('checkout.errDistMax', {
              maxKm: DELIVERY_CONFIG.maxDistanceKm,
              village: DELIVERY_CONFIG.allowedVillage,
            })
          : ''
    : '';

  const buildOrderPayload = () => ({
    customerName,
    customerPhone,
    customerEmail,
    fulfillmentType,
    villageName: isDelivery ? villageName : DELIVERY_CONFIG.allowedVillage,
    addressLine: isDelivery ? addressLine : '',
    landmark: isDelivery ? landmark : '',
    distanceKm: isDelivery ? Number(parsedDistance.toFixed(2)) : 0,
    notes,
    items: cartItems.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category || item.categoryName || '',
      price: Number(item.price || 0),
      quantity: item.quantity,
    })),
  });

  const enrichOrderForCache = (orderObj) => {
    if (!orderObj) return orderObj;
    const thumbById = new Map(
      cartItems.map((c) => [String(c.id), c.imageUrl || DEFAULT_PRODUCT_THUMB])
    );
    const thumbByName = new Map(
      cartItems.map((c) => [String(c.name || '').toLowerCase(), c.imageUrl || DEFAULT_PRODUCT_THUMB])
    );
    const items = Array.isArray(orderObj.items)
      ? orderObj.items.map((it) => ({
          ...it,
          imageUrl:
            it.imageUrl ||
            thumbById.get(String(it.productId || it.id || '')) ||
            thumbByName.get(String(it.productName || it.name || '').toLowerCase()) ||
            DEFAULT_PRODUCT_THUMB,
        }))
      : [];
    return { ...orderObj, items };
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
      setErrorMsg(t('checkout.errContact'));
      return;
    }

    const basePayload = buildOrderPayload();
    setSubmitting(true);

    if (paymentMethod === 'offline') {
      setSubmittingStep('placing');
      try {
        const res = await submitCheckoutOrder({
          ...basePayload,
          paymentMethod: 'offline',
        });
        const enrichedOrder = enrichOrderForCache(res?.order);
        const finalResult = { ...res, order: enrichedOrder };
        setCompletedOrder(finalResult);
        if (enrichedOrder) {
          setCachedOrders(saveCachedPlacedOrder(enrichedOrder));
        }
        trackEvent('purchase', {
          transaction_id: enrichedOrder?.orderNumber || '',
          currency: 'INR',
          value: Number(enrichedOrder?.totalInr ?? enrichedOrder?.totalPaise / 100 ?? subtotal),
          payment_type: 'offline',
          fulfillment_type: fulfillmentType,
        });
        onClearCart?.();
      } catch (err) {
        if (!customerName.trim() || !customerPhone.trim()) {
          setEditingContact(true);
        }
        setErrorMsg(err.message || t('checkout.errGenericOrder'));
      } finally {
        setSubmitting(false);
        setSubmittingStep('');
      }
      return;
    }

    setSubmittingStep('initiating');
    let paidPaymentId = '';
    try {
      const rzpOrder = await createRazorpayCheckoutOrder(basePayload);
      const checkoutResult = await openRazorpayCheckout({
        keyId: rzpOrder.keyId,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        orderId: rzpOrder.razorpayOrderId,
        orderNumber: rzpOrder.orderNumber,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        fulfillmentType,
        themeColor: theme.colors.primary,
      });

      if (checkoutResult.status !== 'paid') {
        setErrorMsg(t('checkout.errCancelled'));
        return;
      }

      const rzpResponse = checkoutResult.response || {};
      paidPaymentId = String(rzpResponse.razorpay_payment_id || '');
      setSubmittingStep('verifying');

      const res = await submitCheckoutOrder({
        ...basePayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpResponse.razorpay_order_id,
        razorpayPaymentId: rzpResponse.razorpay_payment_id,
        razorpaySignature: rzpResponse.razorpay_signature,
        checkoutToken: rzpOrder.checkoutToken,
      });

      const enrichedOrder = enrichOrderForCache(res?.order);
      const finalResult = { ...res, order: enrichedOrder };
      setCompletedOrder(finalResult);
      if (enrichedOrder) {
        setCachedOrders(saveCachedPlacedOrder(enrichedOrder));
      }
      trackEvent('purchase', {
        transaction_id: enrichedOrder?.orderNumber || '',
        currency: 'INR',
        value: Number(enrichedOrder?.totalInr ?? enrichedOrder?.totalPaise / 100 ?? subtotal),
        payment_type: 'razorpay',
        fulfillment_type: fulfillmentType,
      });
      onClearCart?.();
    } catch (err) {
      if (!customerName.trim() || !customerPhone.trim()) {
        setEditingContact(true);
      }
      const baseErr = err?.message || t('checkout.errGenericPay');
      setErrorMsg(paidPaymentId ? `${baseErr} (Payment Ref: ${paidPaymentId})` : baseErr);
    } finally {
      setSubmitting(false);
      setSubmittingStep('');
    }
  };

  if (completedOrder?.order) {
    const order = completedOrder.order;
    const isOnlineOrder =
      order.paymentMethod === 'razorpay' || order.paymentMethod === 'upi_razorpay_mock';
    return (
      <section className="section page-hero-surface checkout-page-section">
        <div className="container">
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">
              <CheckCircle2 size={15} aria-hidden="true" />
              {t('checkout.confirmedBadge')}
            </span>

            <h1 className="page-title">
              {t('checkout.thankYou')} <span className="text-accent">{order.customerName}</span>
            </h1>

            <p className="section-subtitle">
              {t('checkout.confirmedMsgPrefix')} <strong>{order.orderNumber}</strong>{' '}
              <strong>
                {order.fulfillmentType === 'pickup'
                  ? t('checkout.confirmedMsgPickup')
                  : t('checkout.confirmedMsgDelivery', { km: order.distanceKm })}
              </strong>{' '}
              {t('checkout.confirmedMsgSuffix')}
            </p>

            {completedOrder.notice && (
              <div className="demo-notice">{completedOrder.notice}</div>
            )}

            {completedOrder.emailNotification?.sent && (
              <div className="auth-success-box" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Mail size={16} aria-hidden="true" />
                  <span>
                    {t('common.invoiceEmailed', {
                      fromEmail: completedOrder.emailNotification.fromEmail,
                      toEmail: order.customerEmail,
                    })}
                  </span>
                </span>
              </div>
            )}

            <div className="checkout-receipt-grid">
              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">{t('checkout.fulfillment')}</div>
                  <div className="tip-row-card__desc">{order.addressLine}</div>
                  {order.landmark && (
                    <div className="tip-row-card__desc">
                      {t('checkout.landmarkPrefix')} {order.landmark}
                    </div>
                  )}
                </div>
                <span className="card-pill-tag">
                  {order.fulfillmentType === 'pickup'
                    ? t('common.storePickup')
                    : t('common.homeDelivery')}
                </span>
              </div>

              <div className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">{t('checkout.payment')}</div>
                  <div className="tip-row-card__desc">
                    {isOnlineOrder
                      ? `Razorpay Online • Ref: ${order.paymentReference}${
                          order.razorpayOrderId ? ` (${order.razorpayOrderId})` : ''
                        }`
                      : order.fulfillmentType === 'pickup'
                        ? t('checkout.payCounter')
                        : t('checkout.payDelivery')}
                  </div>
                </div>
                <span className="card-pill-tag">{order.paymentStatus}</span>
              </div>
            </div>

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('checkout.itemsTotal')}</span>
                <span>₹{Number(order.subtotalInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">
                  {t('checkout.deliveryFee')}{' '}
                  {order.fulfillmentType === 'delivery'
                    ? `(${order.distanceKm} km${
                        Number(order.distanceKm) <= DELIVERY_CONFIG.freeDistanceKm
                          ? ` — ${t('checkout.freeFirst5')}`
                          : ` • ₹${DELIVERY_CONFIG.ratePerKmInr}/km`
                      })`
                    : `(${t('common.storePickup')})`}
                </span>
                <span>
                  {Number(order.deliveryFeeInr) === 0
                    ? t('common.free')
                    : `₹${Number(order.deliveryFeeInr).toFixed(2)}`}
                </span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>{t('checkout.toPayPaid')}</strong>
                <strong>₹{Number(order.totalInr).toFixed(2)}</strong>
              </div>
            </div>

            {Array.isArray(order.items) && order.items.length > 0 && (
              <div className="checkout-items-list">
                {order.items.map((item, idx) => {
                  const itemName = item.productName || item.name || 'Medicine Item';
                  const itemQty = Number(item.quantity || 1);
                  const itemLineTotal = Number(
                    item.lineTotalInr ?? Number(item.unitPriceInr ?? item.price ?? 0) * itemQty
                  );
                  return (
                    <div key={`${item.productId || item.id || itemName}-${idx}`} className="checkout-item-compact">
                      <div className="checkout-item-compact__info">
                        <img
                          src={item.imageUrl || DEFAULT_PRODUCT_THUMB}
                          alt={itemName}
                          className="cart-item-thumb"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => applySafeImageFallback(e, DEFAULT_PRODUCT_THUMB)}
                        />
                        <div className="checkout-item-compact__text">
                          <div className="tip-row-card__title">{itemName}</div>
                          <div className="tip-row-card__desc">
                            {t('common.qty')}: {itemQty} &bull; <strong>₹{itemLineTotal.toFixed(2)}</strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {order.fulfillmentType === 'delivery' && (
              <QrPassCard
                kind="order"
                refNumber={order.orderNumber}
                customerName={order.customerName}
                qrToken={order.qrToken || ''}
                qrVerifyUrl={order.qrVerifyUrl || ''}
                title={t('checkout.qrTitle')}
                subtitle={t('checkout.qrSubtitle')}
              />
            )}

            <div className="hero-cta-group">
              <AppLink to="/" className="btn btn--primary">
                <Home size={16} aria-hidden="true" />
                <span>{t('common.backToHomepage')}</span>
              </AppLink>
              <AppLink to="/products" className="btn btn--secondary">
                <span>{t('checkout.browseMore')}</span>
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
              {t('checkout.emptyBadge')}
            </span>
            <h1 className="page-title">
              {t('checkout.emptyLead')}{' '}
              <span className="text-accent">{t('checkout.emptyAccent')}</span>
            </h1>
            <p className="section-subtitle">{t('checkout.emptyDesc')}</p>
            <div>
              <AppLink to="/products" className="btn btn--primary">
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{t('checkout.browseMeds')}</span>
              </AppLink>
            </div>

            {cachedOrders.length > 0 && (
              <>
                <hr className="admin-section-divider" />
                <div className="auth-row-between">
                  <h2 className="auth-card__title">{t('checkout.recentOrders')}</h2>
                  <span className="card-pill-tag">
                    {t('checkout.savedCount', { count: cachedOrders.length })}
                  </span>
                </div>
                <div className="checkout-items-list">
                  {cachedOrders.slice(0, 6).map((ord) => (
                    <div key={ord.orderNumber} className="cart-item-row">
                      <div>
                        <div className="tip-row-card__title">{ord.orderNumber}</div>
                        <div className="tip-row-card__desc">
                          {ord.fulfillmentType === 'delivery'
                            ? t('checkout.confirmedMsgDelivery', { km: ord.distanceKm })
                            : t('common.storePickup')}{' '}
                          &bull; <strong>₹{Number(ord.totalInr).toFixed(2)}</strong> ({ord.paymentStatus})
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => setCompletedOrder({ ok: true, order: ord })}
                      >
                        {t('checkout.viewReceipt')}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  const submitButtonLabel =
    submittingStep === 'initiating'
      ? t('checkout.openingRzp')
      : submittingStep === 'verifying'
        ? t('checkout.verifyingPay')
        : submitting
          ? t('checkout.placingOrder')
          : paymentMethod === 'razorpay'
            ? t('checkout.proceedPay', { total: grandTotal.toFixed(2) })
            : t('checkout.placeOrder', { total: grandTotal.toFixed(2) });

  return (
    <section className="section page-hero-surface checkout-page-section">
      <div className="container">
        <div className="checkout-topbar">
          <div className="checkout-topbar__left">
            <AppLink to="/products" className="btn btn--secondary btn--sm">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>{t('checkout.continueShopping')}</span>
            </AppLink>
            <div className="checkout-topbar__title-wrap">
              <h1 className="checkout-page-title">{t('checkout.title')}</h1>
              <span className="card-pill-tag">
                {totalUnits} {totalUnits === 1 ? t('common.itemSingular') : t('common.itemPlural')}
              </span>
            </div>
          </div>

          <div className="checkout-topbar__trust">
            <ShieldCheck size={16} className="text-primary-brand" aria-hidden="true" />
            <span>{t('checkout.trustBadge')}</span>
          </div>

          <button
            type="button"
            className="btn btn--accent btn--sm checkout-mobile-jump"
            onClick={() => summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <span>{t('checkout.billAndPay', { total: grandTotal.toFixed(0) })}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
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
                  <h2 className="auth-card__title">{t('checkout.step1Title')}</h2>
                  <p className="benefit-card__desc">
                    {t('checkout.step1Desc', { address: DELIVERY_CONFIG.storeAddress })}
                  </p>
                </div>
              </div>

              <div className="checkout-option-grid">
                <button
                  type="button"
                  disabled={submitting}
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
                    <span className="card-pill-tag">{t('common.free')}</span>
                  </div>
                  <div className="tip-row-card__title">{t('checkout.pickupTitle')}</div>
                  <p className="benefit-card__desc">{t('checkout.pickupDesc')}</p>
                </button>

                <button
                  type="button"
                  disabled={submitting}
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
                    <span className="card-pill-tag">{t('checkout.freeFirst5')}</span>
                  </div>
                  <div className="tip-row-card__title">{t('checkout.deliveryTitle')}</div>
                  <p className="benefit-card__desc">
                    {t('checkout.deliveryDesc', {
                      village: DELIVERY_CONFIG.allowedVillage,
                      maxKm: DELIVERY_CONFIG.maxDistanceKm,
                      rate: DELIVERY_CONFIG.ratePerKmInr,
                    })}
                  </p>
                </button>
              </div>

              {isDelivery && (
                <div className="checkout-delivery-box">
                  <div className="checkout-distance-header">
                    <span className="field-label">
                      {t('checkout.distanceHeader', {
                        village: DELIVERY_CONFIG.allowedVillage,
                        freeKm: DELIVERY_CONFIG.freeDistanceKm,
                        rate: DELIVERY_CONFIG.ratePerKmInr,
                      })}
                    </span>
                  </div>

                  <div className="checkout-distance-pills" role="group" aria-label={t('checkout.quickDistAria')}>
                    {DISTANCE_PRESETS.map((km) => {
                      const presetFee = calculateDeliveryFeeInr(km);
                      return (
                        <button
                          key={km}
                          type="button"
                          disabled={submitting}
                          className={`policy-pill-link ${
                            Number(distanceInput) === km ? 'policy-pill-link--active' : ''
                          }`}
                          onClick={() => setDistanceInput(String(km))}
                        >
                          {km} km ({presetFee === 0 ? t('common.free') : `₹${presetFee}`})
                        </button>
                      );
                    })}
                  </div>

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">{t('common.villageLabel')}</span>
                      <input
                        type="text"
                        className="form-input"
                        value={villageName}
                        onChange={(e) => setVillageName(e.target.value)}
                        placeholder="Satanpur"
                        disabled={submitting}
                        required
                      />
                    </label>

                    <label className="field-group">
                      <span className="field-label">
                        {t('common.exactDistanceLabel', { maxKm: DELIVERY_CONFIG.maxDistanceKm })}
                      </span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max={DELIVERY_CONFIG.maxDistanceKm}
                        className="form-input"
                        value={distanceInput}
                        onChange={(e) => setDistanceInput(e.target.value)}
                        placeholder="2"
                        disabled={submitting}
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
                    <span className="field-label">{t('common.addressSatanpurLabel')}</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={t('common.addressSatanpurPlaceholder')}
                      minLength={5}
                      value={addressLine}
                      onChange={(e) => setAddressLine(e.target.value)}
                      disabled={submitting}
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
                    <h2 className="auth-card__title">{t('checkout.step2Title')}</h2>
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
                    disabled={submitting}
                    onClick={() => setEditingContact((v) => !v)}
                  >
                    {editingContact ? t('common.done') : t('common.edit')}
                  </button>
                )}
              </div>

              {editingContact && (
                <>
                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">{t('common.fullName')}</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={t('checkout.namePlaceholder')}
                        minLength={2}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        disabled={submitting}
                        required
                      />
                    </label>

                    <label className="field-group">
                      <span className="field-label">{t('common.mobileNumber')}</span>
                      <input
                        type="tel"
                        className="form-input"
                        placeholder="+91 98XXXXXXXX"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        disabled={submitting}
                        required
                      />
                    </label>
                  </div>

                  <label className="field-group">
                    <span className="field-label">
                      {t('checkout.emailInvoiceLong', { email: 'account@medicsyspharmacy.in' })}
                    </span>
                    <input
                      type="email"
                      className="form-input"
                      placeholder="you@example.com"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      disabled={submitting}
                    />
                  </label>
                </>
              )}

              <button
                type="button"
                className="checkout-optional-toggle"
                onClick={() => setShowOptionalExtras((prev) => !prev)}
                aria-expanded={showOptionalExtras}
              >
                <span>
                  {showOptionalExtras ? t('checkout.hideOptional') : t('checkout.addOptional')}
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
                    {!editingContact && (
                      <label className="field-group">
                        <span className="field-label">{t('checkout.emailInvoiceShort')}</span>
                        <input
                          type="email"
                          className="form-input"
                          placeholder="you@example.com"
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          disabled={submitting}
                        />
                      </label>
                    )}

                    {isDelivery && (
                      <label className="field-group">
                        <span className="field-label">{t('checkout.landmarkOpt')}</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder={t('checkout.landmarkPlaceholder')}
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          disabled={submitting}
                        />
                      </label>
                    )}
                  </div>

                  <label className="field-group">
                    <span className="field-label">{t('checkout.notesOpt')}</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={t('checkout.notesPlaceholder')}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      disabled={submitting}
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
                  <h2 className="auth-card__title">{t('checkout.step3Title')}</h2>
                </div>
              </div>

              {!razorpayConfigured && (
                <div className="demo-notice">{t('checkout.rzpUnconfigured')}</div>
              )}

              <div className="checkout-pay-list">
                <button
                  type="button"
                  disabled={submitting || !razorpayConfigured}
                  className={`checkout-pay-row ${
                    paymentMethod === 'razorpay' ? 'checkout-pay-row--active' : ''
                  }`}
                  onClick={() => {
                    setPaymentMethod('razorpay');
                    setErrorMsg('');
                  }}
                >
                  <div className="checkout-pay-row__left">
                    <span className="icon-circle">
                      <Smartphone size={17} aria-hidden="true" />
                    </span>
                    <div>
                      <div className="tip-row-card__title">{t('common.razorpayTitle')}</div>
                      <div className="tip-row-card__desc">{t('common.razorpayCheckoutDesc')}</div>
                    </div>
                  </div>
                  <span className="card-pill-tag">
                    {isRazorpayTestMode ? t('common.testMode') : t('common.upiCards')}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  className={`checkout-pay-row ${
                    paymentMethod === 'offline' ? 'checkout-pay-row--active' : ''
                  }`}
                  onClick={() => {
                    setPaymentMethod('offline');
                    setErrorMsg('');
                  }}
                >
                  <div className="checkout-pay-row__left">
                    <span className="icon-circle">
                      <Wallet size={17} aria-hidden="true" />
                    </span>
                    <div>
                      <div className="tip-row-card__title">
                        {isDelivery ? t('checkout.payOnDelivery') : t('checkout.payAtStore')}
                      </div>
                      <div className="tip-row-card__desc">
                        {isDelivery ? t('checkout.payOnDeliveryDesc') : t('checkout.payAtStoreDesc')}
                      </div>
                    </div>
                  </div>
                  <span className="card-pill-tag">{t('common.offline')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Sticky Order & Bill Summary */}
          <aside
            id="checkout-bill-summary"
            ref={summaryRef}
            className="card account-sidebar checkout-summary-sidebar"
          >
            <div className="auth-row-between">
              <h2 className="auth-card__title">{t('checkout.billSummary')}</h2>
              <span className="benefit-card__desc">
                {totalUnits} {totalUnits === 1 ? t('common.itemSingular') : t('common.itemPlural')}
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
                      <img
                        src={item.imageUrl || DEFAULT_PRODUCT_THUMB}
                        alt={item.name}
                        className="cart-item-thumb"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => applySafeImageFallback(e, DEFAULT_PRODUCT_THUMB)}
                      />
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
                    <div className="sku-card__stepper" aria-label={t('card.qtyAria', { name: item.name })}>
                      <button
                        type="button"
                        className="sku-card__step-btn"
                        disabled={submitting}
                        onClick={() => onUpdateQty(item.id, -1)}
                        aria-label={t('card.decQty', { name: item.name })}
                      >
                        <Minus size={12} aria-hidden="true" />
                      </button>
                      <span className="sku-card__step-val">{item.quantity}</span>
                      <button
                        type="button"
                        className="sku-card__step-btn"
                        disabled={submitting}
                        onClick={() => onUpdateQty(item.id, 1)}
                        aria-label={t('card.incQty', { name: item.name })}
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
                <span>{t('checkout.savingsBanner', { savings: totalSavings.toFixed(0) })}</span>
              </div>
            )}

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('checkout.itemTotal')}</span>
                <span>₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">
                  {t('checkout.deliveryFee')}
                  {isDelivery && distanceValidPositive && !distanceExceedsMax
                    ? ` (${parsedDistance} km)`
                    : ''}
                </span>
                <span className={deliveryFee === 0 ? 'checkout-free-text' : ''}>
                  {deliveryFee === 0
                    ? isDelivery
                      ? t('checkout.freeFirst5')
                      : `${t('common.free')} (₹0.00)`
                    : `₹${deliveryFee.toFixed(2)}`}
                </span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>{t('checkout.toPay')}</strong>
                <strong>₹{grandTotal.toFixed(2)}</strong>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn--accent"
              style={{ width: '100%' }}
              disabled={submitting || Boolean(deliveryValidationError)}
            >
              <span>{submitButtonLabel}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </aside>
        </form>
      </div>
    </section>
  );
}
