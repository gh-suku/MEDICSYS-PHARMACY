import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Filter, RefreshCw, Search, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ProductCard } from '../components/ProductCard';
import { CATALOG_PAGE_SIZE, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink, useRouter } from '../router/RouterContext';
import { fetchPaginatedProducts } from '../services/catalogApi';
import { applySafeImageFallback } from '../utils/catalogCache';

/**
 * 1mg-inspired Category & Full Catalog Page (`/products` and `/category/:slug`).
 * Fetches strictly 3 products at a time from the cached, paginated backend API
 * with debounced server search, filtering, sorting, and "Show Next 3 More".
 */
export function CategoryPage({
  categorySlug = '',
  categories = [],
  categoriesTotal = null,
  categoriesHasMore = false,
  loadingMoreCategories = false,
  onLoadMoreCategories = null,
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
  const [debouncedQuery, setDebouncedQuery] = useState(initialQ);
  const [rxFilter, setRxFilter] = useState('all'); // 'all' | 'otc' | 'rx'
  const [sortBy, setSortBy] = useState('featured'); // 'featured' | 'price_asc' | 'price_desc' | 'discount'
  const [visibleCatLimit, setVisibleCatLimit] = useState(CATALOG_PAGE_SIZE);

  // Seed initial view from SSR/parent products (strictly capped to 3) to avoid blank flash
  const seedMatchingProducts = useMemo(() => {
    let list = Array.isArray(products) ? products : [];
    if (categorySlug) {
      list = list.filter(
        (p) => p.categorySlug === categorySlug || p.categoryId === categorySlug
      );
    }
    return list.slice(0, CATALOG_PAGE_SIZE);
  }, [products, categorySlug]);

  const [items, setItems] = useState(seedMatchingProducts);
  const [activeCategoryRemote, setActiveCategoryRemote] = useState(null);
  const [total, setTotal] = useState(seedMatchingProducts.length);
  const [hasMore, setHasMore] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState(false);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    setSearchQuery(initialQ);
  }, [initialQ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const activeCategory = useMemo(() => {
    if (!categorySlug) return null;
    return (
      categories.find((c) => c.slug === categorySlug || c.id === categorySlug) ||
      activeCategoryRemote ||
      null
    );
  }, [categories, categorySlug, activeCategoryRemote]);

  const cartQtyById = useMemo(() => {
    const map = new Map();
    for (const item of cartItems) {
      map.set(item.id, item.quantity);
    }
    return map;
  }, [cartItems]);

  // Fetch page 0 (limit=3) from server whenever category, debounced query, rx, or sort changes
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const seq = ++reqSeqRef.current;
    setLoadingPage(true);
    setPageError(false);

    fetchPaginatedProducts({
      offset: 0,
      limit: CATALOG_PAGE_SIZE,
      category: categorySlug,
      q: debouncedQuery,
      rx: rxFilter,
      sort: sortBy,
    })
      .then((res) => {
        if (reqSeqRef.current !== seq) return;
        const nextItems = Array.isArray(res?.products) ? res.products : [];
        if (res?.activeCategory) setActiveCategoryRemote(res.activeCategory);
        else if (!categorySlug) setActiveCategoryRemote(null);
        setItems(nextItems);
        setTotal(Number(res?.total ?? nextItems.length));
        setHasMore(Boolean(res?.hasMore));
        if (res?.catalogUnavailable) setPageError(true);
      })
      .catch(() => {
        if (reqSeqRef.current !== seq) return;
        setPageError(true);
      })
      .finally(() => {
        if (reqSeqRef.current === seq) {
          setLoadingPage(false);
        }
      });

    return () => {
      // Stale responses ignored via reqSeqRef
    };
  }, [categorySlug, debouncedQuery, rxFilter, sortBy]);

  const handleLoadMoreProducts = async () => {
    if (loadingMore || !hasMore) return;
    const seq = ++reqSeqRef.current;
    setLoadingMore(true);
    try {
      const res = await fetchPaginatedProducts({
        offset: items.length,
        limit: CATALOG_PAGE_SIZE,
        category: categorySlug,
        q: debouncedQuery,
        rx: rxFilter,
        sort: sortBy,
      });
      if (reqSeqRef.current !== seq) return;
      const nextBatch = Array.isArray(res?.products) ? res.products : [];
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...nextBatch.filter((p) => !seen.has(p.id))];
      });
      setTotal(Number(res?.total ?? items.length + nextBatch.length));
      setHasMore(Boolean(res?.hasMore));
    } catch {
      if (reqSeqRef.current === seq) setPageError(true);
    } finally {
      if (reqSeqRef.current === seq) setLoadingMore(false);
    }
  };

  const handleShowMoreCategories = async () => {
    const nextLimit = visibleCatLimit + CATALOG_PAGE_SIZE;
    if (nextLimit <= categories.length || !categoriesHasMore || !onLoadMoreCategories) {
      setVisibleCatLimit(nextLimit);
      return;
    }
    await onLoadMoreCategories();
    setVisibleCatLimit(nextLimit);
  };

  const totalCatCount =
    Number.isFinite(Number(categoriesTotal)) && Number(categoriesTotal) >= categories.length
      ? Number(categoriesTotal)
      : categories.length;
  const visibleCategories = categories.slice(0, visibleCatLimit);
  const canShowMoreCats = visibleCatLimit < categories.length || Boolean(categoriesHasMore && onLoadMoreCategories);

  const pageTitle = activeCategory
    ? activeCategory.name || activeCategory.title
    : t('catPage.allTitle');
  const pageSubtitle = activeCategory
    ? activeCategory.description || activeCategory.subtitle
    : t('catPage.allSubtitle', { count: totalCatCount });

  const isLoadingInitial = (loadingPage || catalogLoading) && items.length === 0;
  const hasLoadError = pageError || catalogError;
  const hasActiveFilters = Boolean(debouncedQuery || rxFilter !== 'all');

  const handleRetry = () => {
    onRetryCatalog?.();
    setDebouncedQuery((q) => q);
    const seq = ++reqSeqRef.current;
    setLoadingPage(true);
    setPageError(false);
    fetchPaginatedProducts({
      offset: 0,
      limit: CATALOG_PAGE_SIZE,
      category: categorySlug,
      q: debouncedQuery,
      rx: rxFilter,
      sort: sortBy,
      forceRefresh: true,
    })
      .then((res) => {
        if (reqSeqRef.current !== seq) return;
        const nextItems = Array.isArray(res?.products) ? res.products : [];
        setItems(nextItems);
        setTotal(Number(res?.total ?? nextItems.length));
        setHasMore(Boolean(res?.hasMore));
      })
      .catch(() => {
        if (reqSeqRef.current === seq) setPageError(true);
      })
      .finally(() => {
        if (reqSeqRef.current === seq) setLoadingPage(false);
      });
  };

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
                : `${totalCatCount} ${
                    totalCatCount === 1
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
                {total}{' '}
                {total === 1
                  ? t('common.productSingular')
                  : t('common.productPlural')}
              </span>
            </div>
          </div>

          {activeCategory?.imageUrl && (
            <div className="catalog-banner-card__visual">
              <img
                src={activeCategory.imageUrl}
                width={96}
                height={96}
                alt={pageTitle}
                loading="lazy"
                decoding="async"
                onError={(e) => applySafeImageFallback(e)}
              />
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
          {visibleCategories.map((cat) => {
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
          {canShowMoreCats && (
            <button
              type="button"
              className="policy-pill-link catalog-strip-pill cat-strip-more-btn"
              disabled={loadingMoreCategories}
              onClick={handleShowMoreCategories}
            >
              {loadingMoreCategories
                ? t('common.loadingMore')
                : `+${CATALOG_PAGE_SIZE} ${t('common.categories')}`}
            </button>
          )}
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

        {isLoadingInitial ? (
          <div className="card catalog-empty-card" data-catalog-loading="true">
            <span className="icon-circle">
              <ShoppingBag size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">{t('catPage.loadingTitle')}</h2>
            <p className="benefit-card__desc">{t('catPage.loadingDesc')}</p>
          </div>
        ) : items.length === 0 ? (
          <div className="card catalog-empty-card">
            <h2 className="auth-card__title">
              {!hasActiveFilters
                ? hasLoadError
                  ? t('catPage.errorTitle')
                  : t('catPage.emptyCatalogTitle')
                : t('catPage.noMatchTitle')}
            </h2>
            <p className="benefit-card__desc">
              {!hasActiveFilters
                ? hasLoadError
                  ? t('catPage.errorDesc')
                  : t('catPage.emptyCatalogDesc')
                : t('catPage.noMatchDesc')}
            </p>
            <div className="hero-cta-group">
              {hasLoadError && !hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={handleRetry}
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
              {!hasActiveFilters ? (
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
          <>
            <div className="sku-grid">
              {items.map((product) => (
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

            {hasMore && (
              <div className="products-view-more-wrap">
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={loadingMore}
                  onClick={handleLoadMoreProducts}
                >
                  <span>{loadingMore ? t('common.loadingMore') : t('common.showNextMore')}</span>
                  <ChevronDown size={17} aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
