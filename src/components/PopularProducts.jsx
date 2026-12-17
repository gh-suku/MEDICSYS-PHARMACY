import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { ProductCard } from './ProductCard';

/**
 * 1mg-inspired Trending / Popular Products shelf on the Homepage.
 */
export function PopularProducts({
  products = [],
  cartItems = [],
  onAddToCart,
  onUpdateQty,
}) {
  const { t } = useLanguage();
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
            <span className="eyebrow-badge">{t('popular.badge')}</span>
            <h2 className="section-title">
              {t('popular.titleLead')}{' '}
              <span className="text-accent">{t('popular.titleAccent')}</span>
            </h2>
            <p className="section-subtitle">{t('popular.subtitle')}</p>
          </div>

          <AppLink to="/products" className="btn btn--primary">
            <span>{t('popular.viewAll', { count: products.length })}</span>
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
