import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, RefreshCw, ShoppingBag } from 'lucide-react';
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { applySafeImageFallback } from '../utils/catalogCache';

/**
 * Section 4 — Featured Products & Categories
 * Renders strictly 3 categories initially and appends 3 more per click
 * ("Show Next 3 More") from the paginated backend API + client cache.
 */
export function FeaturedProducts({
  categories = [],
  categoriesTotal = null,
  categoriesHasMore = false,
  loadingMoreCategories = false,
  onLoadMoreCategories = null,
  products = [],
  loading = false,
  loadError = false,
  onRetry,
  onSelectCategory,
}) {
  const { t } = useLanguage();
  const [visibleLimit, setVisibleLimit] = useState(CATALOG_PAGE_SIZE);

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

  const totalCount =
    Number.isFinite(Number(categoriesTotal)) && Number(categoriesTotal) >= categories.length
      ? Number(categoriesTotal)
      : categories.length;

  const visibleCategories = categories.slice(0, visibleLimit);
  const hasMoreLocal = visibleLimit < categories.length;
  const hasMoreRemote = Boolean(categoriesHasMore && onLoadMoreCategories);
  const hasMore = hasMoreLocal || hasMoreRemote;

  const handleShowNext = async () => {
    const nextLimit = visibleLimit + CATALOG_PAGE_SIZE;
    if (nextLimit <= categories.length || !hasMoreRemote) {
      setVisibleLimit(nextLimit);
      return;
    }
    await onLoadMoreCategories?.();
    setVisibleLimit(nextLimit);
  };

  const handleShowFewer = () => {
    setVisibleLimit(CATALOG_PAGE_SIZE);
  };

  return (
    <section id="products" className="section">
      <div className="container">
        <div className="products-top-row">
          <div className="section-header">
            <span className="eyebrow-badge">{t('featured.badge')}</span>
            <h2 className="section-title">
              {t('featured.titleLead')}{' '}
              <span className="text-accent">{t('featured.titleAccent')}</span>
            </h2>
            <p className="section-subtitle">
              {totalCount > 0
                ? t('featured.subtitleCount', {
                    count: totalCount,
                    noun:
                      totalCount === 1
                        ? t('common.categorySingular').toLowerCase()
                        : t('common.categoryPlural').toLowerCase(),
                  })
                : t('featured.subtitleDefault')}
            </p>
          </div>

          <AppLink to="/products" className="btn btn--primary">
            <span>{t('featured.shopAll')}</span>
            <ArrowRight size={17} aria-hidden="true" />
          </AppLink>
        </div>

        {categories.length === 0 ? (
          loading ? (
            <div className="card catalog-empty-card" data-catalog-loading="true">
              <span className="icon-circle">
                <ShoppingBag size={22} aria-hidden="true" />
              </span>
              <h3 className="auth-card__title">{t('featured.loadingTitle')}</h3>
              <p className="benefit-card__desc">{t('featured.loadingDesc')}</p>
            </div>
          ) : (
            <div className="card catalog-empty-card">
              <span className="icon-circle">
                <ShoppingBag size={22} aria-hidden="true" />
              </span>
              <h3 className="auth-card__title">
                {loadError ? t('featured.errorTitle') : t('featured.refreshingTitle')}
              </h3>
              <p className="benefit-card__desc">
                {loadError ? t('featured.errorDesc') : t('featured.refreshingDesc')}
              </p>
              <div className="hero-cta-group">
                {loadError && onRetry && (
                  <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
                    <RefreshCw size={15} aria-hidden="true" />
                    <span>{t('featured.refreshBtn')}</span>
                  </button>
                )}
                <AppLink to="/prescription-medicines" className="btn btn--accent btn--sm">
                  {t('common.uploadRx')}
                </AppLink>
                <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                  {t('common.bookDoctor')}
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                  {t('common.bookLabTests')}
                </AppLink>
              </div>
            </div>
          )
        ) : (
          <>
            <div className="catalog-category-strip" role="navigation" aria-label={t('common.categories')}>
              <AppLink to="/products" className="policy-pill-link catalog-strip-pill policy-pill-link--active">
                {t('featured.allCats', { count: totalCount })}
              </AppLink>
              {visibleCategories.map((cat) => (
                <AppLink
                  key={`strip-${cat.id || cat.slug}`}
                  to={`/category/${encodeURIComponent(cat.slug || cat.id)}`}
                  className="policy-pill-link catalog-strip-pill"
                >
                  <span>{cat.name || cat.title}</span>
                </AppLink>
              ))}
            </div>

            <div className="products-grid">
              {visibleCategories.map((category) => {
                const title = category.name || category.title;
                const imageSrc = category.imageUrl || category.image || '/images/products/tablets-capsules.svg';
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
                        onError={(e) => applySafeImageFallback(e)}
                      />
                    </div>

                    <div className="product-card__body">
                      <h3 className="product-card__title">{title}</h3>
                      <p className="product-card__subtitle">{category.subtitle}</p>
                    </div>

                    <div className="product-card__footer">
                      <span className="card-pill-tag">
                        {count} {count === 1 ? t('common.productSingular') : t('common.productPlural')}
                      </span>
                      <span className="product-card__cta">
                        {t('featured.browse')}
                        <ArrowRight size={15} aria-hidden="true" />
                      </span>
                    </div>
                  </AppLink>
                );
              })}
            </div>

            {(hasMore || visibleLimit > CATALOG_PAGE_SIZE) && (
              <div className="products-view-more-wrap">
                {hasMore && (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={loadingMoreCategories}
                    onClick={handleShowNext}
                  >
                    <span>
                      {loadingMoreCategories
                        ? t('common.loadingMore')
                        : t('featured.showNext')}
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
                    <span>{t('featured.showFewer')}</span>
                    <ChevronUp size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
