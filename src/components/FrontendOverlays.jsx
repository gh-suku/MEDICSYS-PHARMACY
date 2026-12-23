import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import {
  healthTipsList,
  pharmacyServices,
} from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink, useRouter } from '../router/RouterContext';
import { fetchPaginatedProducts, searchCatalog } from '../services/catalogApi';
import { applySafeImageFallback } from '../utils/catalogCache';

/**
 * Reusable Modal / Drawer Backdrop wrapper
 */
function OverlayShell({ title, onClose, drawer = false, children }) {
  const { t } = useLanguage();
  return (
    <div
      className={`overlay-backdrop ${drawer ? 'overlay-backdrop--drawer' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={drawer ? 'drawer-panel' : 'modal-panel'}>
        <div className="modal-header">
          <h3 className="modal-title">{title}</h3>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('overlay.closeAria', { title })}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Interactive Search Modal across live categories, products, services, and health tips
 */
export function SearchModal({
  categories = [],
  products = [],
  onClose,
  onSelectCategory,
  onSelectTip,
  onAddToCart,
}) {
  const { navigate } = useRouter();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [remoteCategories, setRemoteCategories] = useState([]);
  const [remoteProducts, setRemoteProducts] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteCategories([]);
      setRemoteProducts([]);
      setSearching(false);
      return undefined;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(() => {
      searchCatalog({ q: trimmed, limit: CATALOG_PAGE_SIZE })
        .then((res) => {
          if (!active) return;
          setRemoteCategories(Array.isArray(res?.categories) ? res.categories : []);
          setRemoteProducts(Array.isArray(res?.products) ? res.products : []);
        })
        .catch(() => {
          if (!active) return;
          setRemoteCategories([]);
          setRemoteProducts([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const activeCats = q && remoteCategories.length > 0 ? remoteCategories : categories;
    const activeProds = q && remoteProducts.length > 0 ? remoteProducts : products;

    const prodItems = activeProds.slice(0, CATALOG_PAGE_SIZE).map((p) => ({
      type: t('search.type.product'),
      id: p.id,
      title: p.name,
      subtitle: `${p.categoryName || t('common.pharmacy')} • ₹${Number(p.price).toFixed(2)}`,
      product: p,
    }));

    const catItems = activeCats.slice(0, CATALOG_PAGE_SIZE).map((c) => ({
      type: t('search.type.category'),
      id: c.id || c.slug,
      title: c.name || c.title,
      subtitle: c.subtitle || c.badge,
      action: () => onSelectCategory(c.id || c.slug),
    }));

    const svcs = pharmacyServices.map((s) => ({
      type: t('search.type.service'),
      id: s.id,
      title: t(`service.${s.id}.title`),
      subtitle: t(`service.${s.id}.desc`),
      href: s.href || '/#services',
    }));

    const tips = healthTipsList.map((tip) => ({
      type: t('search.type.tip'),
      id: tip.id,
      title: t(`tip.${tip.id}.title`),
      subtitle: t(`tip.${tip.id}.desc`),
      action: () => onSelectTip(tip.id),
    }));

    if (!q) return [...catItems, ...prodItems];
    if (remoteProducts.length > 0 || remoteCategories.length > 0) {
      const staticMatches = [...svcs, ...tips].filter(
        (item) =>
          String(item.title || '').toLowerCase().includes(q) ||
          String(item.subtitle || '').toLowerCase().includes(q)
      );
      return [...prodItems, ...catItems, ...staticMatches.slice(0, 3)];
    }
    return [...prodItems, ...catItems, ...svcs, ...tips].filter(
      (item) =>
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.subtitle || '').toLowerCase().includes(q) ||
        String(item.type || '').toLowerCase().includes(q)
    );
  }, [query, categories, products, remoteCategories, remoteProducts, onSelectCategory, onSelectTip, t]);

  return (
    <OverlayShell title={t('search.title')} onClose={onClose}>
      <div style={{ position: 'relative' }}>
        <input
          type="search"
          className="form-input"
          aria-label={t('search.aria')}
          placeholder={t('search.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      <div className="tips-list">
        {searching && results.length === 0 ? (
          <p className="benefit-card__desc">{t('common.loadingMore')}</p>
        ) : results.length === 0 ? (
          <p className="benefit-card__desc">{t('search.empty')}</p>
        ) : (
          results.slice(0, 9).map((item) => (
            <div key={`${item.type}-${item.id}`} className="cart-item-row">
              {item.product ? (
                <AppLink
                  to={`/product/${encodeURIComponent(item.product.slug || item.product.id)}`}
                  onClick={onClose}
                  style={{ minWidth: 0, flex: 1 }}
                >
                  <div className="tip-row-card__title">{item.title}</div>
                  <div className="tip-row-card__desc">{item.subtitle}</div>
                </AppLink>
              ) : (
                <div>
                  <div className="tip-row-card__title">{item.title}</div>
                  <div className="tip-row-card__desc">{item.subtitle}</div>
                </div>
              )}
              {item.product && onAddToCart ? (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => {
                    onClose();
                    onAddToCart(item.product);
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{t('common.add')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="eyebrow-badge"
                  onClick={() => {
                    onClose();
                    if (item.action) {
                      item.action();
                    } else if (item.href) {
                      navigate(item.href);
                    }
                  }}
                >
                  {item.type}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </OverlayShell>
  );
}

/**
 * Slide-Over Shopping Cart Drawer with direct Checkout navigation
 */
export function CartDrawer({
  items,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onProceedToCheckout,
  onClose,
}) {
  const { t } = useLanguage();
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + Number(item.price || 0) * item.quantity,
    0
  );

  return (
    <OverlayShell title={t('cart.title', { count: totalCount })} onClose={onClose} drawer>
      <div className="demo-notice">
        <strong>{t('common.storePickup')} (₹0)</strong> {t('cart.noticePrefix')}{' '}
        <strong>{t('common.homeDelivery')}</strong> {t('cart.noticeDetail')}{' '}
        {t('cart.noticeLead')}
      </div>

      {items.length === 0 ? (
        <div style={{ textAlign: 'center', paddingBlock: 'var(--space-2xl)' }}>
          <div className="icon-circle" style={{ marginInline: 'auto', marginBottom: 'var(--space-md)' }}>
            <ShoppingBag size={24} />
          </div>
          <p className="benefit-card__title" style={{ marginBottom: 'var(--space-xs)' }}>
            {t('cart.emptyTitle')}
          </p>
          <p className="benefit-card__desc">{t('cart.emptyDesc')}</p>
        </div>
      ) : (
        <>
          <div className="tips-list">
            {items.map((item) => {
              const unitPrice = Number(item.price || 0);
              const lineTotal = unitPrice * item.quantity;
              return (
                <div key={item.id} className="cart-item-row">
                  <div className="admin-row-with-thumb">
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="cart-item-thumb"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => applySafeImageFallback(e)}
                      />
                    )}
                    <div>
                      <div className="tip-row-card__title">{item.name}</div>
                      <div className="tip-row-card__desc">
                        {item.category || item.categoryName} &bull;{' '}
                        <strong>₹{unitPrice.toFixed(2)}</strong> ({t('cart.lineLabel')} ₹
                        {lineTotal.toFixed(2)})
                      </div>
                    </div>
                  </div>
                  <div className="qty-controls">
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={t('card.decQty', { name: item.name })}
                      onClick={() => onUpdateQty(item.id, -1)}
                    >
                      -
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={t('card.incQty', { name: item.name })}
                      onClick={() => onUpdateQty(item.id, 1)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('cart.removeAria', { name: item.name })}
                      onClick={() => onRemoveItem(item.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="cart-summary-box">
            <div className="auth-row-between">
              <span className="benefit-card__desc">{t('cart.subtotal')}</span>
              <strong className="tip-row-card__title">₹{subtotal.toFixed(2)}</strong>
            </div>
            <p className="benefit-card__desc" style={{ marginTop: '4px' }}>
              {t('cart.nextStepNote')}
            </p>
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', gap: 'var(--space-sm)' }}>
            <button type="button" className="btn btn--secondary" onClick={onClearCart}>
              {t('common.clear')}
            </button>
            <button
              type="button"
              className="btn btn--accent"
              onClick={onProceedToCheckout}
              style={{ flex: 1 }}
            >
              <span>{t('cart.checkoutBtn', { total: subtotal.toFixed(2) })}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </OverlayShell>
  );
}

/**
 * Category Modal showing live products with images & ₹ pricing
 */
export function CategoryModal({
  categoryId,
  categories = [],
  products = [],
  onAddToCart,
  onClose,
}) {
  const { t } = useLanguage();
  const category = categories.find((c) => c.id === categoryId || c.slug === categoryId);
  const [catProducts, setCatProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!category) return undefined;
    let active = true;
    setLoading(true);
    fetchPaginatedProducts({
      offset: 0,
      limit: CATALOG_PAGE_SIZE,
      category: category.slug || category.id,
    })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.products) ? res.products : [];
        setCatProducts(list);
        setTotal(Number(res?.total ?? list.length));
        setHasMore(Boolean(res?.hasMore));
      })
      .catch(() => {
        if (!active) return;
        const fallback = products
          .filter(
            (p) =>
              p.categoryId === category.id ||
              p.categorySlug === category.slug ||
              p.categoryId === category.slug
          )
          .slice(0, CATALOG_PAGE_SIZE);
        setCatProducts(fallback);
        setTotal(fallback.length);
        setHasMore(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category, products]);

  if (!category) return null;

  const handleLoadMore = async () => {
    if (!hasMore || loading) return;
    setLoading(true);
    try {
      const res = await fetchPaginatedProducts({
        offset: catProducts.length,
        limit: CATALOG_PAGE_SIZE,
        category: category.slug || category.id,
      });
      const next = Array.isArray(res?.products) ? res.products : [];
      setCatProducts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...next.filter((p) => !seen.has(p.id))];
      });
      setTotal(Number(res?.total ?? catProducts.length + next.length));
      setHasMore(Boolean(res?.hasMore));
    } finally {
      setLoading(false);
    }
  };

  const categoryTitle = category.name || category.title;
  const categoryImage = category.imageUrl || category.image || '/images/products/tablets-capsules.svg';

  return (
    <OverlayShell title={categoryTitle} onClose={onClose}>
      <div className="product-card__visual">
        <span className="product-card__badge">{category.badge}</span>
        <img
          src={categoryImage}
          alt={categoryTitle}
          className="product-card__img"
          loading="lazy"
          decoding="async"
          onError={(e) => applySafeImageFallback(e)}
        />
      </div>

      <p className="benefit-card__desc">{category.description || category.subtitle}</p>

      <div className="tips-list">
        {loading && catProducts.length === 0 ? (
          <div className="demo-notice">{t('common.loadingMore')}</div>
        ) : catProducts.length === 0 ? (
          <div className="demo-notice">
            {t('catModal.empty', { title: categoryTitle })}
          </div>
        ) : (
          catProducts.map((product) => (
            <div key={product.id} className="cart-item-row">
              <div className="admin-row-with-thumb">
                <img
                  src={product.imageUrl || categoryImage}
                  alt={product.name}
                  className="cart-item-thumb"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => applySafeImageFallback(e, categoryImage)}
                />
                <div>
                  <div className="tip-row-card__title">{product.name}</div>
                  <div className="tip-row-card__desc">
                    {product.packSize ? `${product.packSize} • ` : ''}
                    <strong>₹{Number(product.price).toFixed(2)}</strong>
                    {Number(product.mrp) > Number(product.price) && (
                      <span className="checkout-mrp-strike"> ₹{Number(product.mrp).toFixed(2)}</span>
                    )}
                    {product.requiresPrescription ? ` • ${t('card.rx')}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() =>
                  onAddToCart({
                    id: product.id,
                    name: product.name,
                    category: categoryTitle,
                    price: Number(product.price),
                    mrp: Number(product.mrp ?? product.price),
                    imageUrl: product.imageUrl || categoryImage,
                  })
                }
              >
                <Plus size={15} aria-hidden="true" />
                <span>{t('common.add')}</span>
              </button>
            </div>
          ))
        )}
      </div>

      {hasMore && (
        <div className="products-view-more-wrap" style={{ marginTop: 'var(--space-sm)' }}>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={handleLoadMore}
          >
            <span>{loading ? t('common.loadingMore') : t('common.showNextMore')}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </OverlayShell>
  );
}

/**
 * Health Tip Detail Modal
 */
export function TipModal({ tipId, onClose }) {
  const { t } = useLanguage();
  const tip = healthTipsList.find((item) => item.id === tipId);
  if (!tip) return null;

  return (
    <OverlayShell title={t(`tip.${tip.id}.title`)} onClose={onClose}>
      <p className="hero-description">{t(`tip.${tip.id}.desc`)}</p>
      <p className="benefit-card__desc">{t(`tip.${tip.id}.note`)}</p>
      <div className="demo-notice">{t('tipModal.note')}</div>
      <button type="button" className="btn btn--primary" onClick={onClose}>
        {t('tipModal.back')}
      </button>
    </OverlayShell>
  );
}

/**
 * Policy / Auth Notice Modal
 */
export function InfoPreviewModal({ mode, detailLabel, onClose }) {
  const { t } = useLanguage();
  if (mode === 'auth') {
    return (
      <OverlayShell title={t('header.loginSignup')} onClose={onClose}>
        <div className="demo-notice">{t('info.authNote')}</div>
        <div style={{ display: 'flex', gap: 'var(--space-sm)', flexWrap: 'wrap' }}>
          <AppLink to="/login" className="btn btn--primary" onClick={onClose}>
            {t('info.goLogin')}
          </AppLink>
          <AppLink to="/signup" className="btn btn--secondary" onClick={onClose}>
            {t('info.createAccount')}
          </AppLink>
        </div>
      </OverlayShell>
    );
  }

  return (
    <OverlayShell title={detailLabel || t('info.defaultTitle')} onClose={onClose}>
      <p className="benefit-card__desc">
        {t('info.reserved', { label: detailLabel || t('info.defaultTitle') })}
      </p>
      <button type="button" className="btn btn--primary" onClick={onClose}>
        {t('common.close')}
      </button>
    </OverlayShell>
  );
}
