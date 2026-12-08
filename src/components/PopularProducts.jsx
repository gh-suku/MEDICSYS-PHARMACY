import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { STARTER_PRODUCTS } from '../data/catalogDefaults';
import { AppLink } from '../router/RouterContext';
import { ProductCard } from './ProductCard';

/**
 * 1mg-inspired Trending / Popular Products shelf on the Homepage.
 * Displays 8 products on desktop and 4 compact 2-column cards on mobile,
 * with inline ADD / qty steppers and direct links to Product Detail pages.
 */
export function PopularProducts({
  products = STARTER_PRODUCTS,
  cartItems = [],
  onAddToCart,
  onUpdateQty,
}) {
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

  const cartQtyById = useMemo(() => {
    const map = new Map();
    for (const item of cartItems) {
      map.set(item.id, item.quantity);
    }
    return map;
  }, [cartItems]);

  if (!products || products.length === 0) return null;

  const visibleProducts = products.slice(0, isMobile ? 4 : 8);

  return (
    <section id="popular-products" className="section section--soft">
      <div className="container">
        <div className="products-top-row">
          <div className="section-header">
            <span className="eyebrow-badge">Trending Healthcare</span>
            <h2 className="section-title">
              Popular <span className="text-accent">Products</span>
            </h2>
            <p className="section-subtitle">
              Everyday medicines, vitamins, and wellness devices ready for Satanpur delivery or
              store pickup.
            </p>
          </div>

          <AppLink to="/products" className="btn btn--primary">
            <span>View All ({products.length})</span>
            <ArrowRight size={17} aria-hidden="true" />
          </AppLink>
        </div>

        <div className="sku-grid">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              cartQuantity={cartQtyById.get(product.id) || 0}
              onAddToCart={(payload) => onAddToCart?.(payload, 1, { openDrawer: false })}
              onUpdateQty={onUpdateQty}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
