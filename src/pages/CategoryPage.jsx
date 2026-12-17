import React, { useEffect, useMemo, useState } from 'react';
import { Filter, RefreshCw, Search, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ProductCard } from '../components/ProductCard';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink, useRouter } from '../router/RouterContext';

/**
 * 1mg-inspired Category & Full Catalog Page (`/products` and `/category/:slug`).
 */
export function CategoryPage({
  categorySlug = '',
  categories = [],
  products = [],
  catalogLoading = false,
  catalogError = false,
  onRetryCatalog,
  cartItems = [],
  onAddToCart,
  onUpdateQty,
}) {
  const { search } = useRouter();
  const { t } = useLanguage();
  const initialQ = useMemo(() => new URLSearchParams(search || '').get('q') || '', [search]);
  const [searchQuery, setSearchQuery] = useState(initialQ);
  const [rxFilter, setRxFilter] = useState('all'); // 'all' | 'otc' | 'rx'
  const [sortBy, setSortBy] = useState('featured'); // 'featured' | 'price_asc' | 'price_desc' | 'discount'

  useEffect(() => {
    setSearchQuery(initialQ);
  }, [initialQ]);

  const activeCategory = useMemo(() => {
    if (!categorySlug) return null;
    return categories.find((c) => c.slug === categorySlug || c.id === categorySlug) || null;
  }, [categories, categorySlug]);

  const cartQtyById = useMemo(() => {
    const map = new Map();
    for (const item of cartItems) {
      map.set(item.id, item.quantity);
    }
    return map;
  }, [cartItems]);

  const filteredProducts = useMemo(() => {
    let list = products;

    if (activeCategory) {
      list = list.filter(
        (p) =>
          p.categoryId === activeCategory.id ||
          p.categorySlug === activeCategory.slug ||
          p.categoryId === activeCategory.slug
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q)) ||
          (p.categoryName && p.categoryName.toLowerCase().includes(q))
      );
    }

    if (rxFilter === 'otc') {
      list = list.filter((p) => !p.requiresPrescription);
    } else if (rxFilter === 'rx') {
      list = list.filter((p) => p.requiresPrescription);
    }

    const sorted = [...list];
    if (sortBy === 'price_asc') {
      sorted.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sortBy === 'price_desc') {
      sorted.sort((a, b) => Number(b.price) - Number(a.price));
    } else if (sortBy === 'discount') {
      const pct = (item) => {
        const p = Number(item.price || 0);
        const m = Number(item.mrp ?? p);
        return m > p && p > 0 ? (m - p) / m : 0;
      };
      sorted.sort((a, b) => pct(b) - pct(a));
    }

    return sorted;
  }, [products, activeCategory, searchQuery, rxFilter, sortBy]);

  const pageTitle = activeCategory
    ? activeCategory.name || activeCategory.title
    : t('catPage.allTitle');
  const pageSubtitle = activeCategory
    ? activeCategory.description || activeCategory.subtitle
    : t('catPage.allSubtitle', { count: categories.length });

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: t('common.home'), to: '/' },
            { label: t('common.categories'), to: '/products' },
            ...(activeCategory ? [{ label: pageTitle }] : []),
          ]}
        />

        <div className="card catalog-banner-card">
          <div className="catalog-banner-card__copy">
            <span className="eyebrow-badge">
              <ShieldCheck size={14} aria-hidden="true" />
              {activeCategory
                ? activeCategory.badge
                : `${categories.length} ${
                    categories.length === 1
                      ? t('common.categorySingular')
                      : t('common.categoryPlural')
                  }`}
            </span>
            <h1 className="page-title catalog-banner-card__title">{pageTitle}</h1>
            <p className="section-subtitle">{pageSubtitle}</p>
            <div className="auth-trust-row">
              <span className="card-pill-tag">
                <Truck size={13} aria-hidden="true" style={{ marginRight: '5px' }} />
                {DELIVERY_CONFIG.allowedVillage} {t('common.homeDelivery')}:{' '}
                {t('common.kmFreeNote', {
                  freeKm: DELIVERY_CONFIG.freeDistanceKm,
                  rate: DELIVERY_CONFIG.ratePerKmInr,
                  maxKm: DELIVERY_CONFIG.maxDistanceKm,
                })}
              </span>
              <span className="card-pill-tag">{t('catPage.pickupFee')}</span>
              <span className="card-pill-tag">
                {filteredProducts.length}{' '}
                {filteredProducts.length === 1
                  ? t('common.productSingular')
                  : t('common.productPlural')}
              </span>
            </div>
          </div>

          {activeCategory?.imageUrl && (
            <div className="catalog-banner-card__visual">
              <img src={activeCategory.imageUrl} width={96} height={96} alt={pageTitle} />
            </div>
          )}
        </div>

        <div className="catalog-category-strip" role="navigation" aria-label={t('common.categories')}>
          <AppLink
            to="/products"
            className={`policy-pill-link catalog-strip-pill ${
              !activeCategory ? 'policy-pill-link--active' : ''
            }`}
          >
            {t('catPage.allTitle')}
          </AppLink>
          {categories.map((cat) => {
            const isCurrent = activeCategory?.slug === cat.slug || activeCategory?.id === cat.id;
            return (
              <AppLink
                key={cat.id || cat.slug}
                to={`/category/${encodeURIComponent(cat.slug)}`}
                className={`policy-pill-link catalog-strip-pill ${
                  isCurrent ? 'policy-pill-link--active' : ''
                }`}
              >
                {cat.name || cat.title}
              </AppLink>
            );
          })}
        </div>

        <div className="card catalog-toolbar">
          <div className="catalog-toolbar__search">
            <Search size={16} className="input-icon" aria-hidden="true" />
            <input
              type="search"
              className="form-input form-input--with-icon"
              aria-label={t('catPage.searchAria')}
              placeholder={t('catPage.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="catalog-toolbar__controls">
            <div className="catalog-filter-pills" role="group" aria-label={t('catPage.filterAria')}>
              <button
                type="button"
                className={`policy-pill-link ${rxFilter === 'all' ? 'policy-pill-link--active' : ''}`}
                onClick={() => setRxFilter('all')}
              >
                {t('common.all')}
              </button>
              <button
                type="button"
                className={`policy-pill-link ${rxFilter === 'otc' ? 'policy-pill-link--active' : ''}`}
                onClick={() => setRxFilter('otc')}
              >
                {t('catPage.otc')}
              </button>
              <button
                type="button"
                className={`policy-pill-link ${rxFilter === 'rx' ? 'policy-pill-link--active' : ''}`}
                onClick={() => setRxFilter('rx')}
              >
                {t('catPage.rxOnly')}
              </button>
            </div>

            <label className="catalog-sort-wrap">
              <Filter size={14} className="text-primary-brand" aria-hidden="true" />
              <select
                className="form-input catalog-sort-select"
                aria-label={t('catPage.sortAria')}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="featured">{t('catPage.sortFeatured')}</option>
                <option value="price_asc">{t('catPage.sortPriceAsc')}</option>
                <option value="price_desc">{t('catPage.sortPriceDesc')}</option>
                <option value="discount">{t('catPage.sortDiscount')}</option>
              </select>
            </label>
          </div>
        </div>

        {catalogLoading && products.length === 0 ? (
          <div className="card catalog-empty-card" data-catalog-loading="true">
            <span className="icon-circle">
              <ShoppingBag size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">{t('catPage.loadingTitle')}</h2>
            <p className="benefit-card__desc">{t('catPage.loadingDesc')}</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="card catalog-empty-card">
            <h2 className="auth-card__title">
              {products.length === 0
                ? catalogError
                  ? t('catPage.errorTitle')
                  : t('catPage.emptyCatalogTitle')
                : t('catPage.noMatchTitle')}
            </h2>
            <p className="benefit-card__desc">
              {products.length === 0
                ? catalogError
                  ? t('catPage.errorDesc')
                  : t('catPage.emptyCatalogDesc')
                : t('catPage.noMatchDesc')}
            </p>
            <div className="hero-cta-group">
              {catalogError && products.length === 0 && onRetryCatalog && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={onRetryCatalog}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>{t('catPage.retryBtn')}</span>
                </button>
              )}
              {(searchQuery || rxFilter !== 'all') && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    setSearchQuery('');
                    setRxFilter('all');
                  }}
                >
                  {t('catPage.resetFilters')}
                </button>
              )}
              {products.length === 0 ? (
                <>
                  <AppLink to="/prescription-medicines" className="btn btn--accent btn--sm">
                    {t('common.uploadRx')}
                  </AppLink>
                  <AppLink to="/" className="btn btn--primary btn--sm">
                    {t('common.backToHomepage')}
                  </AppLink>
                </>
              ) : (
                <AppLink to="/products" className="btn btn--primary btn--sm">
                  {t('catPage.viewAllProducts')}
                </AppLink>
              )}
            </div>
          </div>
        ) : (
          <div className="sku-grid">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                cartQuantity={cartQtyById.get(product.id) || 0}
                onAddToCart={onAddToCart}
                onUpdateQty={onUpdateQty}
                fallbackImage={activeCategory?.imageUrl}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
