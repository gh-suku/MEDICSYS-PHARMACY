import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { ProductCard } from './ProductCard';

/**
 * 1mg-inspired Trending / Popular Products shelf on the Homepage.
 * Renders strictly 3 products initially and appends 3 more per click
 * ("Show Next 3 More") from the paginated backend API + client cache.
 */
export function PopularProducts({
  products = [],
  productsTotal = null,
  productsHasMore = false,
  loadingMoreProducts = false,
  onLoadMoreProducts = null,
  cartItems = [],
  onAddToCart,
  onUpdateQty,
}) {
  const { t } = useLanguage();
  const [visibleLimit, setVisibleLimit] = useState(CATALOG_PAGE_SIZE);

  const cartQtyById = useMemo(() => {
    const map = new Map();
    for (const item of cartItems) {
      map.set(item.id, item.quantity);
    }
    return map;
  }, [cartItems]);

  if (!products || products.length === 0) return null;

  const totalCount =
    Number.isFinite(Number(productsTotal)) && Number(productsTotal) >= products.length
      ? Number(productsTotal)
      : products.length;

  const visibleProducts = products.slice(0, visibleLimit);
  const hasMoreLocal = visibleLimit < products.length;
  const hasMoreRemote = Boolean(productsHasMore && onLoadMoreProducts);
  const hasMore = hasMoreLocal || hasMoreRemote;

  const handleShowNext = async () => {
    const nextLimit = visibleLimit + CATALOG_PAGE_SIZE;
    if (nextLimit <= products.length || !hasMoreRemote) {
      setVisibleLimit(nextLimit);
      return;
    }
    await onLoadMoreProducts?.();
    setVisibleLimit(nextLimit);
  };

  const handleShowFewer = () => {
    setVisibleLimit(CATALOG_PAGE_SIZE);
  };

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
            <span>{t('popular.viewAll', { count: totalCount })}</span>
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

        {(hasMore || visibleLimit > CATALOG_PAGE_SIZE) && (
          <div className="products-view-more-wrap">
            {hasMore && (
              <button
                type="button"
                className="btn btn--secondary"
                disabled={loadingMoreProducts}
                onClick={handleShowNext}
              >
                <span>
                  {loadingMoreProducts
                    ? t('common.loadingMore')
                    : t('popular.showNext')}
                </span>
                <ChevronDown size={17} aria-hidden="true" />
              </button>
            )}
            {visibleLimit > CATALOG_PAGE_SIZE && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleShowFewer}
              >
                <span>{t('popular.showFewer')}</span>
                <ChevronUp size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
