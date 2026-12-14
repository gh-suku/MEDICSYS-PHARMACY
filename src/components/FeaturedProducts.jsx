import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, RefreshCw, ShoppingBag } from 'lucide-react';
import {
  DESKTOP_INITIAL_CATEGORY_COUNT,
  MOBILE_INITIAL_CATEGORY_COUNT,
} from '../data/catalogDefaults';
import { AppLink } from '../router/RouterContext';

/**
 * Section 4 — Featured Products & Categories
 * Displays active pharmacy categories from the live catalog with clean
 * customer-facing loading, retry, and empty states.
 */
export function FeaturedProducts({
  categories = [],
  products = [],
  loading = false,
  loadError = false,
  onRetry,
  onSelectCategory,
}) {
  const [expanded, setExpanded] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 640px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const productCountByCategory = useMemo(() => {
    const counts = new Map();
    for (const prod of products) {
      const idKey = prod.categoryId;
      const slugKey = prod.categorySlug;
      if (idKey) counts.set(idKey, (counts.get(idKey) || 0) + 1);
      if (slugKey && slugKey !== idKey) counts.set(slugKey, (counts.get(slugKey) || 0) + 1);
    }
    return counts;
  }, [products]);

  const initialCount = isMobile ? MOBILE_INITIAL_CATEGORY_COUNT : DESKTOP_INITIAL_CATEGORY_COUNT;
  const visibleCategories = expanded ? categories : categories.slice(0, initialCount);
  const hiddenCount = Math.max(0, categories.length - initialCount);

  return (
    <section id="products" className="section">
      <div className="container">
        <div className="products-top-row">
          <div className="section-header">
            <span className="eyebrow-badge">Featured Categories</span>
            <h2 className="section-title">
              Trusted by <span className="text-accent">Families</span>
            </h2>
            <p className="section-subtitle">
              {categories.length > 0
                ? `Browse ${categories.length} pharmacy ${
                    categories.length === 1 ? 'category' : 'categories'
                  } — available for Store Pickup or Satanpur Home Delivery.`
                : 'Browse trusted medicines and healthcare essentials available for Store Pickup or Satanpur Home Delivery.'}
            </p>
          </div>

          <AppLink to="/products" className="btn btn--primary">
            <span>Shop All Products</span>
            <ArrowRight size={17} aria-hidden="true" />
          </AppLink>
        </div>

        {categories.length === 0 ? (
          loading ? (
            <div className="card catalog-empty-card" data-catalog-loading="true">
              <span className="icon-circle">
                <ShoppingBag size={22} aria-hidden="true" />
              </span>
              <h3 className="auth-card__title">Loading Pharmacy Categories...</h3>
              <p className="benefit-card__desc">
                Fetching available medicines and healthcare essentials for Store Pickup or Satanpur
                Home Delivery.
              </p>
            </div>
          ) : (
            <div className="card catalog-empty-card">
              <span className="icon-circle">
                <ShoppingBag size={22} aria-hidden="true" />
              </span>
              <h3 className="auth-card__title">
                {loadError ? 'Catalog Temporarily Unavailable' : 'Medicines Catalog Refreshing'}
              </h3>
              <p className="benefit-card__desc">
                {loadError
                  ? 'We could not load our pharmacy categories right now. You can retry below, upload a prescription, or book Doctor Consultancies and Lab Tests online.'
                  : 'Our online medicine categories are currently being refreshed. Meanwhile, you can upload your doctor prescription, book Doctor Consultancies, or schedule Lab Tests online.'}
              </p>
              <div className="hero-cta-group">
                {loadError && onRetry && (
                  <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
                    <RefreshCw size={15} aria-hidden="true" />
                    <span>Refresh Catalog</span>
                  </button>
                )}
                <AppLink to="/prescription-medicines" className="btn btn--accent btn--sm">
                  Upload Prescription (Rx)
                </AppLink>
                <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                  Book Doctor Consultancy
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                  Book Lab Tests
                </AppLink>
              </div>
            </div>
          )
        ) : (
          <>
            <div className="catalog-category-strip" role="navigation" aria-label="Quick Pharmacy Categories">
              <AppLink to="/products" className="policy-pill-link catalog-strip-pill policy-pill-link--active">
                All Categories ({categories.length})
              </AppLink>
              {categories.map((cat) => (
                <AppLink
                  key={`strip-${cat.id || cat.slug}`}
                  to={`/category/${encodeURIComponent(cat.slug || cat.id)}`}
                  className="policy-pill-link catalog-strip-pill"
                >
                  <span>{cat.name || cat.title}</span>
                </AppLink>
              ))}
            </div>

            <div className={`products-grid ${expanded ? '' : 'products-grid--collapsed'}`}>
              {visibleCategories.map((category) => {
                const title = category.name || category.title;
                const imageSrc = category.imageUrl || category.image;
                const count =
                  category.productCount ??
                  productCountByCategory.get(category.id) ??
                  productCountByCategory.get(category.slug) ??
                  0;

                const catSlug = category.slug || category.id;
                return (
                  <AppLink
                    key={category.id || category.slug}
                    to={`/category/${encodeURIComponent(catSlug)}`}
                    className="card product-card"
                    onClick={(e) => {
                      if (onSelectCategory) {
                        e.preventDefault();
                        onSelectCategory(catSlug);
                      }
                    }}
                  >
                    <div className="product-card__visual">
                      <span className="product-card__badge">{category.badge}</span>
                      <span className="product-card__ring" aria-hidden="true" />
                      <img
                        src={imageSrc}
                        width={88}
                        height={88}
                        alt={title}
                        className="product-card__img"
                        loading="lazy"
                        decoding="async"
                      />
                    </div>

                    <div className="product-card__body">
                      <h3 className="product-card__title">{title}</h3>
                      <p className="product-card__subtitle">{category.subtitle}</p>
                    </div>

                    <div className="product-card__footer">
                      <span className="card-pill-tag">
                        {count} {count === 1 ? 'Product' : 'Products'}
                      </span>
                      <span className="product-card__cta">
                        Browse
                        <ArrowRight size={15} aria-hidden="true" />
                      </span>
                    </div>
                  </AppLink>
                );
              })}
            </div>

            {categories.length > initialCount && (
              <div className="products-view-more-wrap">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => setExpanded((prev) => !prev)}
                >
                  {expanded ? (
                    <>
                      <span>Show Fewer Categories</span>
                      <ChevronUp size={17} aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      <span>View More Categories ({hiddenCount} more)</span>
                      <ChevronDown size={17} aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
