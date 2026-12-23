import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Home,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ProductCard } from '../components/ProductCard';
import { calculateDeliveryFeeInr, CATALOG_PAGE_SIZE, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { fetchProductBySlug } from '../services/catalogApi';
import { trackEvent } from '../utils/analytics';
import { applySafeImageFallback } from '../utils/catalogCache';

/**
 * 1mg-inspired Product Detail Page (`/product/:slug`).
 */
export function ProductDetailPage({
  productSlug,
  categories = [],
  products = [],
  catalogLoading = false,
  catalogError = false,
  onRetryCatalog,
  cartItems = [],
  onAddToCart,
  onUpdateQty,
  onBuyNow,
}) {
  const { t } = useLanguage();
  const [quantity, setQuantity] = useState(1);
  const [estKm, setEstKm] = useState(2);

  const localProduct = useMemo(
    () =>
      products.find((p) => p.slug === productSlug || p.id === productSlug) || null,
    [products, productSlug]
  );

  const [remoteProduct, setRemoteProduct] = useState(null);
  const [remoteCategory, setRemoteCategory] = useState(null);
  const [remoteRelated, setRemoteRelated] = useState([]);
  const [loadingSingle, setLoadingSingle] = useState(false);

  useEffect(() => {
    if (localProduct || !productSlug || typeof window === 'undefined') {
      setRemoteProduct(null);
      setRemoteCategory(null);
      setRemoteRelated([]);
      return undefined;
    }
    let active = true;
    setLoadingSingle(true);
    fetchProductBySlug(productSlug)
      .then((res) => {
        if (!active) return;
        setRemoteProduct(res?.product || null);
        setRemoteCategory(res?.category || null);
        setRemoteRelated(Array.isArray(res?.relatedProducts) ? res.relatedProducts.slice(0, CATALOG_PAGE_SIZE) : []);
      })
      .catch(() => {
        if (!active) return;
        setRemoteProduct(null);
      })
      .finally(() => {
        if (active) setLoadingSingle(false);
      });
    return () => {
      active = false;
    };
  }, [localProduct, productSlug]);

  const product = localProduct || remoteProduct;

  const category = useMemo(() => {
    if (!product) return null;
    if (remoteCategory && remoteCategory.id === product.categoryId) return remoteCategory;
    return (
      categories.find(
        (c) =>
          c.id === product.categoryId ||
          c.slug === product.categorySlug ||
          c.id === product.categorySlug
      ) || null
    );
  }, [categories, product, remoteCategory]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    if (remoteRelated.length > 0) return remoteRelated.slice(0, CATALOG_PAGE_SIZE);
    return products
      .filter(
        (p) =>
          p.id !== product.id &&
          (p.categoryId === product.categoryId || p.categorySlug === product.categorySlug)
      )
      .slice(0, CATALOG_PAGE_SIZE);
  }, [products, product, remoteRelated]);

  const cartQtyById = useMemo(() => {
    const map = new Map();
    for (const item of cartItems) {
      map.set(item.id, item.quantity);
    }
    return map;
  }, [cartItems]);

  useEffect(() => {
    if (!product?.id) return;
    trackEvent('view_item', {
      currency: 'INR',
      value: product.requiresPrescription ? 0 : Number(product.price || 0),
      items: [
        {
          item_id: product.id || product.slug,
          item_name: product.name,
          item_category: product.categoryName || category?.name || 'Pharmacy',
        },
      ],
    });
  }, [
    product?.id,
    product?.slug,
    product?.name,
    product?.price,
    product?.requiresPrescription,
    product?.categoryName,
    category?.name,
  ]);

  if ((catalogLoading && products.length === 0) || loadingSingle) {
    return (
      <section className="section page-hero-surface">
        <div className="container">
          <div className="card checkout-confirmation-card" data-catalog-loading="true">
            <span className="eyebrow-badge">
              <ShoppingBag size={14} aria-hidden="true" />
              Medicsys Pharmacy
            </span>
            <h1 className="page-title">
              {t('pdp.loadingTitleLead')}{' '}
              <span className="text-accent">{t('pdp.loadingTitleAccent')}</span>
            </h1>
            <p className="section-subtitle">{t('pdp.loadingDesc')}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!product) {
    return (
      <section className="section page-hero-surface">
        <div className="container">
          <Breadcrumbs
            items={[
              { label: t('common.home'), to: '/' },
              { label: t('common.products'), to: '/products' },
              { label: t('pdp.unavailableBadge') },
            ]}
          />
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">{t('pdp.unavailableBadge')}</span>
            <h1 className="page-title">
              {t('pdp.notFoundLead')}{' '}
              <span className="text-accent">{t('pdp.notFoundAccent')}</span>
            </h1>
            <p className="section-subtitle">
              {catalogError ? t('pdp.notFoundErrDesc') : t('pdp.notFoundDesc')}
            </p>
            <div className="hero-cta-group">
              {catalogError && onRetryCatalog && (
                <button type="button" className="btn btn--secondary" onClick={onRetryCatalog}>
                  <RefreshCw size={16} aria-hidden="true" />
                  <span>{t('common.retry')}</span>
                </button>
              )}
              <AppLink to="/products" className="btn btn--primary">
                {t('common.browseAllProducts')}
              </AppLink>
              <AppLink to="/" className="btn btn--secondary">
                {t('common.backToHomepage')}
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const price = Number(product.price || 0);
  const mrp = Number(product.mrp ?? price);
  const hasDiscount = mrp > price && price > 0;
  const savings = hasDiscount ? mrp - price : 0;
  const discountPct = hasDiscount ? Math.round((savings / mrp) * 100) : 0;
  const inStock = Number(product.stockCount ?? 1) > 0;
  const imageSrc =
    product.imageUrl || category?.imageUrl || '/images/products/tablets-capsules.svg';

  const cartPayload = {
    id: product.id,
    name: product.name,
    category: product.categoryName || category?.name || t('common.pharmacy'),
    price,
    mrp,
    imageUrl: imageSrc,
  };

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: t('common.home'), to: '/' },
            ...(product.categorySlug
              ? [
                  {
                    label: product.categoryName || category?.name || t('common.products'),
                    to: `/category/${encodeURIComponent(product.categorySlug)}`,
                  },
                ]
              : [{ label: t('common.products'), to: '/products' }]),
            { label: product.name },
          ]}
        />

        <div className="card product-detail-grid">
          <div className="product-detail-media">
            {!product.requiresPrescription && discountPct > 0 && (
              <span className="sku-card__discount product-detail-badge">
                {t('card.off', { pct: discountPct })}
              </span>
            )}
            <img
              src={imageSrc}
              width={280}
              height={280}
              alt={product.name}
              className="product-detail-media__img"
              decoding="async"
              onError={(e) => applySafeImageFallback(e, category?.imageUrl || '/images/products/tablets-capsules.svg')}
            />
          </div>

          <div className="product-detail-info">
            <div className="product-detail-tags">
              <span className="eyebrow-badge">
                {product.categoryName || category?.name || t('common.pharmacy')}
              </span>
              <span className={product.requiresPrescription ? 'admin-badge-dummy' : 'card-pill-tag'}>
                {product.requiresPrescription ? t('pdp.rxRequired') : t('pdp.otcAvailable')}
              </span>
              <span className="card-pill-tag">
                {inStock ? t('pdp.inStock', { count: product.stockCount }) : t('pdp.outOfStock')}
              </span>
            </div>

            <h1 className="product-detail-title">{product.name}</h1>

            <p className="benefit-card__desc">
              {product.brand ? t('pdp.manufacturedBy', { brand: product.brand }) : t('pdp.medicsysCare')}
              {product.packSize ? ` • ${product.packSize}` : ''}
              {product.dosageForm ? ` • ${product.dosageForm}` : ''}
              {product.sku ? ` • SKU: ${product.sku}` : ''}
            </p>

            <div className="product-detail-price-box">
              <div className="product-detail-price-row">
                <strong className="product-detail-price">₹{price.toFixed(2)}</strong>
                {hasDiscount && (
                  <>
                    <span className="product-detail-mrp">{t('pdp.mrp', { mrp: mrp.toFixed(2) })}</span>
                    {!product.requiresPrescription && (
                      <span className="card-pill-tag">
                        {t('pdp.saveBadge', { savings: savings.toFixed(0), pct: discountPct })}
                      </span>
                    )}
                  </>
                )}
              </div>
              <span className="benefit-card__desc">
                {product.requiresPrescription ? t('pdp.taxNoteRx') : t('pdp.taxNote')}
              </span>
            </div>

            <div className="product-detail-actions">
              <div className="sku-card__stepper product-detail-qty" aria-label={t('pdp.selectQtyAria')}>
                <button
                  type="button"
                  className="sku-card__step-btn"
                  aria-label={t('pdp.decQty')}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  <Minus size={15} aria-hidden="true" />
                </button>
                <span className="sku-card__step-val">{quantity}</span>
                <button
                  type="button"
                  className="sku-card__step-btn"
                  aria-label={t('pdp.incQty')}
                  onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                >
                  <Plus size={15} aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                className="btn btn--primary product-detail-btn"
                disabled={!inStock}
                onClick={() => onAddToCart?.(cartPayload, quantity)}
              >
                <ShoppingCart size={17} aria-hidden="true" />
                <span>{t('pdp.addToCart')}</span>
              </button>

              <button
                type="button"
                className="btn btn--accent product-detail-btn"
                disabled={!inStock}
                onClick={() => onBuyNow?.(cartPayload, quantity)}
              >
                <span>{t('pdp.buyNow')}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>

            <div className="product-detail-fulfillment">
              <div className="tip-row-card__title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Truck size={17} className="text-primary-brand" aria-hidden="true" />
                <span>{t('pdp.fulfillmentTitle', { village: DELIVERY_CONFIG.allowedVillage })}</span>
              </div>

              <div className="product-detail-fulfillment__rows">
                <div className="product-detail-fulfillment__row">
                  <Store size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    <strong>{t('common.storePickup')}:</strong>{' '}
                    {t('pdp.pickupDetail', { address: DELIVERY_CONFIG.storeAddress })}
                  </span>
                </div>
                <div className="product-detail-fulfillment__row">
                  <Home size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    <strong>{t('pdp.homeDeliveryVillage', { village: DELIVERY_CONFIG.allowedVillage })}</strong>{' '}
                    {t('pdp.deliveryDetail', {
                      freeKm: DELIVERY_CONFIG.freeDistanceKm,
                      rate: DELIVERY_CONFIG.ratePerKmInr,
                      maxKm: DELIVERY_CONFIG.maxDistanceKm,
                    })}
                  </span>
                </div>
              </div>

              <div className="checkout-distance-pills" role="group" aria-label={t('pdp.estimateAria')}>
                {[2, 5, 8, 10, 12, 15].map((km) => {
                  const fee = calculateDeliveryFeeInr(km);
                  return (
                    <button
                      key={km}
                      type="button"
                      className={`policy-pill-link ${estKm === km ? 'policy-pill-link--active' : ''}`}
                      onClick={() => setEstKm(km)}
                    >
                      {km} km = {fee === 0 ? t('common.free') : `₹${fee}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="product-detail-highlights">
              <h2 className="tip-row-card__title">{t('pdp.overviewTitle')}</h2>
              <p className="benefit-card__desc">
                {product.description || t('pdp.overviewFallback')}
              </p>
              <div className="product-detail-assurances">
                <span>
                  <CheckCircle2 size={14} className="text-primary-brand" aria-hidden="true" />{' '}
                  {t('pdp.genuineBatch')}
                </span>
                <span>
                  <ShieldCheck size={14} className="text-primary-brand" aria-hidden="true" />{' '}
                  {t('pdp.pharmacistChecked')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {relatedProducts.length > 0 && (
          <div className="product-related-section">
            <div className="products-top-row">
              <div className="section-header" style={{ marginBottom: 0 }}>
                <h2 className="section-title">
                  {t('pdp.relatedLead')}{' '}
                  <span className="text-accent">{product.categoryName || t('common.categorySingular')}</span>
                </h2>
              </div>
              {category && (
                <AppLink
                  to={`/category/${encodeURIComponent(category.slug)}`}
                  className="btn btn--secondary btn--sm"
                >
                  {t('pdp.viewCategory')}
                </AppLink>
              )}
            </div>

            <div className="sku-grid">
              {relatedProducts.map((rel) => (
                <ProductCard
                  key={rel.id}
                  product={rel}
                  cartQuantity={cartQtyById.get(rel.id) || 0}
                  onAddToCart={onAddToCart}
                  onUpdateQty={onUpdateQty}
                  fallbackImage={category?.imageUrl}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
