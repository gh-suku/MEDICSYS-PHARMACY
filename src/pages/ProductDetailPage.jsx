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
import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { AppLink } from '../router/RouterContext';
import { trackEvent } from '../utils/analytics';

/**
 * 1mg-inspired Product Detail Page (`/product/:slug`).
 * Displays full pricing/discount breakdown, stock status, quantity selector,
 * Add to Cart + Buy Now actions, Satanpur pickup/delivery estimator, and related items.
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
  const [quantity, setQuantity] = useState(1);
  const [estKm, setEstKm] = useState(2);

  const product = useMemo(
    () =>
      products.find((p) => p.slug === productSlug || p.id === productSlug) || null,
    [products, productSlug]
  );

  const category = useMemo(() => {
    if (!product) return null;
    return (
      categories.find(
        (c) =>
          c.id === product.categoryId ||
          c.slug === product.categorySlug ||
          c.id === product.categorySlug
      ) || null
    );
  }, [categories, product]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return products
      .filter(
        (p) =>
          p.id !== product.id &&
          (p.categoryId === product.categoryId || p.categorySlug === product.categorySlug)
      )
      .slice(0, 4);
  }, [products, product]);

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
  }, [product?.id, product?.slug, product?.name, product?.price, product?.requiresPrescription, product?.categoryName, category?.name]);

  if (catalogLoading && products.length === 0) {
    return (
      <section className="section page-hero-surface">
        <div className="container">
          <div className="card checkout-confirmation-card" data-catalog-loading="true">
            <span className="eyebrow-badge">
              <ShoppingBag size={14} aria-hidden="true" />
              Medicsys Pharmacy
            </span>
            <h1 className="page-title">
              Loading <span className="text-accent">Product Details...</span>
            </h1>
            <p className="section-subtitle">
              Fetching pricing, pack details, and Satanpur delivery availability.
            </p>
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
              { label: 'Home', to: '/' },
              { label: 'Products', to: '/products' },
              { label: 'Product Unavailable' },
            ]}
          />
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">Product Unavailable</span>
            <h1 className="page-title">
              Product <span className="text-accent">Not Found</span>
            </h1>
            <p className="section-subtitle">
              {catalogError
                ? 'We could not load the pharmacy catalog right now. Please try again or browse available categories.'
                : 'We could not locate that medicine or healthcare item. Browse our categories to view available products.'}
            </p>
            <div className="hero-cta-group">
              {catalogError && onRetryCatalog && (
                <button type="button" className="btn btn--secondary" onClick={onRetryCatalog}>
                  <RefreshCw size={16} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )}
              <AppLink to="/products" className="btn btn--primary">
                Browse All Products
              </AppLink>
              <AppLink to="/" className="btn btn--secondary">
                Back to Homepage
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
    category: product.categoryName || category?.name || 'Pharmacy',
    price,
    mrp,
    imageUrl: imageSrc,
  };

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            ...(product.categorySlug
              ? [
                  {
                    label: product.categoryName || category?.name || 'Products',
                    to: `/category/${encodeURIComponent(product.categorySlug)}`,
                  },
                ]
              : [{ label: 'Products', to: '/products' }]),
            { label: product.name },
          ]}
        />

        <div className="card product-detail-grid">
          <div className="product-detail-media">
            {!product.requiresPrescription && discountPct > 0 && (
              <span className="sku-card__discount product-detail-badge">
                {discountPct}% OFF
              </span>
            )}
            <img
              src={imageSrc}
              width={280}
              height={280}
              alt={product.name}
              className="product-detail-media__img"
            />
          </div>

          <div className="product-detail-info">
            <div className="product-detail-tags">
              <span className="eyebrow-badge">
                {product.categoryName || category?.name || 'Pharmacy'}
              </span>
              <span className={product.requiresPrescription ? 'admin-badge-dummy' : 'card-pill-tag'}>
                {product.requiresPrescription ? 'Prescription Required (Rx)' : 'OTC Available'}
              </span>
              <span className="card-pill-tag">
                {inStock ? `In Stock (${product.stockCount})` : 'Out of Stock'}
              </span>
            </div>

            <h1 className="product-detail-title">{product.name}</h1>

            <p className="benefit-card__desc">
              {product.brand ? `Manufactured / Marketed by ${product.brand}` : 'Medicsys Care'}
              {product.packSize ? ` • ${product.packSize}` : ''}
              {product.dosageForm ? ` • ${product.dosageForm}` : ''}
              {product.sku ? ` • SKU: ${product.sku}` : ''}
            </p>

            <div className="product-detail-price-box">
              <div className="product-detail-price-row">
                <strong className="product-detail-price">₹{price.toFixed(2)}</strong>
                {hasDiscount && (
                  <>
                    <span className="product-detail-mrp">MRP ₹{mrp.toFixed(2)}</span>
                    {!product.requiresPrescription && (
                      <span className="card-pill-tag">
                        Save ₹{savings.toFixed(0)} ({discountPct}% OFF)
                      </span>
                    )}
                  </>
                )}
              </div>
              <span className="benefit-card__desc">
                {product.requiresPrescription
                  ? 'Inclusive of all taxes • Dispensed only against a valid doctor prescription reviewed by our pharmacist.'
                  : 'Inclusive of all taxes'}
              </span>
            </div>

            <div className="product-detail-actions">
              <div className="sku-card__stepper product-detail-qty" aria-label="Select quantity">
                <button
                  type="button"
                  className="sku-card__step-btn"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  <Minus size={15} aria-hidden="true" />
                </button>
                <span className="sku-card__step-val">{quantity}</span>
                <button
                  type="button"
                  className="sku-card__step-btn"
                  aria-label="Increase quantity"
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
                <span>Add to Cart</span>
              </button>

              <button
                type="button"
                className="btn btn--accent product-detail-btn"
                disabled={!inStock}
                onClick={() => onBuyNow?.(cartPayload, quantity)}
              >
                <span>Buy Now</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>

            <div className="product-detail-fulfillment">
              <div className="tip-row-card__title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Truck size={17} className="text-primary-brand" aria-hidden="true" />
                <span>Fulfillment in {DELIVERY_CONFIG.allowedVillage}</span>
              </div>

              <div className="product-detail-fulfillment__rows">
                <div className="product-detail-fulfillment__row">
                  <Store size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    <strong>Store Pickup:</strong> FREE at {DELIVERY_CONFIG.storeAddress}
                  </span>
                </div>
                <div className="product-detail-fulfillment__row">
                  <Home size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    <strong>Home Delivery ({DELIVERY_CONFIG.allowedVillage} Only):</strong> First{' '}
                    {DELIVERY_CONFIG.freeDistanceKm} km FREE, then ₹{DELIVERY_CONFIG.ratePerKmInr}/km
                    up to {DELIVERY_CONFIG.maxDistanceKm} km
                  </span>
                </div>
              </div>

              <div className="checkout-distance-pills" role="group" aria-label="Estimate Satanpur delivery fee">
                {[2, 5, 8, 10, 12, 15].map((km) => {
                  const fee = calculateDeliveryFeeInr(km);
                  return (
                    <button
                      key={km}
                      type="button"
                      className={`policy-pill-link ${estKm === km ? 'policy-pill-link--active' : ''}`}
                      onClick={() => setEstKm(km)}
                    >
                      {km} km = {fee === 0 ? 'FREE' : `₹${fee}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="product-detail-highlights">
              <h2 className="tip-row-card__title">Product Overview &amp; Quality</h2>
              <p className="benefit-card__desc">
                {product.description ||
                  'Authentic healthcare formulation stored and dispensed under Medicsys Pharmacy quality standards.'}
              </p>
              <div className="product-detail-assurances">
                <span>
                  <CheckCircle2 size={14} className="text-primary-brand" aria-hidden="true" /> 100%
                  Genuine Batch
                </span>
                <span>
                  <ShieldCheck size={14} className="text-primary-brand" aria-hidden="true" />{' '}
                  Pharmacist Checked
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
                  Related in <span className="text-accent">{product.categoryName || 'Category'}</span>
                </h2>
              </div>
              {category && (
                <AppLink
                  to={`/category/${encodeURIComponent(category.slug)}`}
                  className="btn btn--secondary btn--sm"
                >
                  View Category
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
