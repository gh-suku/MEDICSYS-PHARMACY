import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import {
  DESKTOP_INITIAL_CATEGORY_COUNT,
  MOBILE_INITIAL_CATEGORY_COUNT,
  STARTER_CATEGORIES,
  STARTER_PRODUCTS,
} from '../data/catalogDefaults';
import { AppLink } from '../router/RouterContext';

/**
 * Section 4 — Featured Products & Categories
 * Displays 6 categories on desktop and 4 on mobile by default, with a
 * "View More Categories" toggle revealing the full 16+ catalog.
 */
export function FeaturedProducts({
  categories = STARTER_CATEGORIES,
  products = STARTER_PRODUCTS,
  onSelectCategory,
  onShowAllProducts,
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
              Browse {categories.length} pharmacy categories — available for Store Pickup or
              Satanpur Home Delivery.
            </p>
          </div>

          <AppLink to="/products" className="btn btn--primary">
            <span>Shop All Products</span>
            <ArrowRight size={17} aria-hidden="true" />
          </AppLink>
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

            return (
              <article
                key={category.id || category.slug}
                className="card product-card"
                role="button"
                tabIndex={0}
                onClick={() => onSelectCategory(category.slug || category.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectCategory(category.slug || category.id);
                  }
                }}
              >
                <div className="product-card__visual">
                  <span className="product-card__badge">{category.badge}</span>
                  <span className="product-card__ring" aria-hidden="true" />
                  <img src={imageSrc} alt={title} className="product-card__img" />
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
              </article>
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
                  <span>
                    View More Categories ({hiddenCount} more)
                  </span>
                  <ChevronDown size={17} aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
