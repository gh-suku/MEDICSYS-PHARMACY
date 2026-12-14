import React, { useEffect, useMemo, useState } from 'react';
import { Filter, RefreshCw, Search, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ProductCard } from '../components/ProductCard';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { AppLink, useRouter } from '../router/RouterContext';

/**
 * 1mg-inspired Category & Full Catalog Page (`/products` and `/category/:slug`).
 * Features horizontal scrollable category pills, search/Rx/sort controls,
 * and a 4-col desktop / 2-col mobile responsive product grid.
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

  const pageTitle = activeCategory ? activeCategory.name || activeCategory.title : 'All Pharmacy Products';
  const pageSubtitle = activeCategory
    ? activeCategory.description || activeCategory.subtitle
    : `Browse all ${categories.length} Medicsys categories & medicines available for Satanpur delivery or store pickup.`;

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Categories', to: '/products' },
            ...(activeCategory ? [{ label: pageTitle }] : []),
          ]}
        />

        <div className="card catalog-banner-card">
          <div className="catalog-banner-card__copy">
            <span className="eyebrow-badge">
              <ShieldCheck size={14} aria-hidden="true" />
              {activeCategory
                ? activeCategory.badge
                : `${categories.length} ${categories.length === 1 ? 'Category' : 'Categories'}`}
            </span>
            <h1 className="page-title catalog-banner-card__title">{pageTitle}</h1>
            <p className="section-subtitle">{pageSubtitle}</p>
            <div className="auth-trust-row">
              <span className="card-pill-tag">
                <Truck size={13} aria-hidden="true" style={{ marginRight: '5px' }} />
                {DELIVERY_CONFIG.allowedVillage} Delivery: First {DELIVERY_CONFIG.freeDistanceKm} km
                FREE, then ₹{DELIVERY_CONFIG.ratePerKmInr}/km (Max {DELIVERY_CONFIG.maxDistanceKm} km)
              </span>
              <span className="card-pill-tag">Store Pickup: ₹0</span>
              <span className="card-pill-tag">
                {filteredProducts.length} {filteredProducts.length === 1 ? 'Product' : 'Products'}
              </span>
            </div>
          </div>

          {activeCategory?.imageUrl && (
            <div className="catalog-banner-card__visual">
              <img src={activeCategory.imageUrl} width={96} height={96} alt={pageTitle} />
            </div>
          )}
        </div>

        <div className="catalog-category-strip" role="navigation" aria-label="Pharmacy Categories">
          <AppLink
            to="/products"
            className={`policy-pill-link catalog-strip-pill ${
              !activeCategory ? 'policy-pill-link--active' : ''
            }`}
          >
            All Products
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
              aria-label="Search medicines, brands, or healthcare essentials"
              placeholder="Search medicines, brands, or essentials..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="catalog-toolbar__controls">
            <div className="catalog-filter-pills" role="group" aria-label="Medicine type filter">
              <button
                type="button"
                className={`policy-pill-link ${rxFilter === 'all' ? 'policy-pill-link--active' : ''}`}
                onClick={() => setRxFilter('all')}
              >
                All
              </button>
              <button
                type="button"
                className={`policy-pill-link ${rxFilter === 'otc' ? 'policy-pill-link--active' : ''}`}
                onClick={() => setRxFilter('otc')}
              >
                OTC
              </button>
              <button
                type="button"
                className={`policy-pill-link ${rxFilter === 'rx' ? 'policy-pill-link--active' : ''}`}
                onClick={() => setRxFilter('rx')}
              >
                Rx Only
              </button>
            </div>

            <label className="catalog-sort-wrap">
              <Filter size={14} className="text-primary-brand" aria-hidden="true" />
              <select
                className="form-input catalog-sort-select"
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="featured">Sort: Featured</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="discount">Highest Discount</option>
              </select>
            </label>
          </div>
        </div>

        {catalogLoading && products.length === 0 ? (
          <div className="card catalog-empty-card" data-catalog-loading="true">
            <span className="icon-circle">
              <ShoppingBag size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">Loading Pharmacy Catalog...</h2>
            <p className="benefit-card__desc">
              Fetching available medicines and healthcare essentials for Satanpur delivery or store
              pickup.
            </p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="card catalog-empty-card">
            <h2 className="auth-card__title">
              {products.length === 0
                ? catalogError
                  ? 'Unable to Load Catalog Right Now'
                  : 'Catalog Updating Soon'
                : 'No Matching Products Found'}
            </h2>
            <p className="benefit-card__desc">
              {products.length === 0
                ? catalogError
                  ? 'We could not load our product catalog right now. Please try again or upload your prescription directly.'
                  : 'Our pharmacy inventory is currently being refreshed. Meanwhile, you can upload your doctor prescription or explore our care services.'
                : 'Try clearing your filter or browsing another category.'}
            </p>
            <div className="hero-cta-group">
              {catalogError && products.length === 0 && onRetryCatalog && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={onRetryCatalog}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Retry Loading Catalog</span>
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
                  Reset Filters
                </button>
              )}
              {products.length === 0 ? (
                <>
                  <AppLink to="/prescription-medicines" className="btn btn--accent btn--sm">
                    Upload Prescription (Rx)
                  </AppLink>
                  <AppLink to="/" className="btn btn--primary btn--sm">
                    Back to Homepage
                  </AppLink>
                </>
              ) : (
                <AppLink to="/products" className="btn btn--primary btn--sm">
                  View All Products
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
