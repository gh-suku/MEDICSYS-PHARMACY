import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  companyInfo,
  healthTipsList,
  pharmacyServices,
} from '../data/siteData';
import { AppLink, useRouter } from '../router/RouterContext';

/**
 * Reusable Modal / Drawer Backdrop wrapper
 */
function OverlayShell({ title, onClose, drawer = false, children }) {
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
            aria-label={`Close ${title}`}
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
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();

    const prodItems = products.map((p) => ({
      type: 'Product',
      id: p.id,
      title: p.name,
      subtitle: `${p.categoryName || 'Pharmacy'} • ₹${Number(p.price).toFixed(2)}`,
      product: p,
    }));

    const catItems = categories.map((c) => ({
      type: 'Category',
      id: c.id || c.slug,
      title: c.name || c.title,
      subtitle: c.subtitle || c.badge,
      action: () => onSelectCategory(c.id || c.slug),
    }));

    const svcs = pharmacyServices.map((s) => ({
      type: 'Service',
      id: s.id,
      title: s.title,
      subtitle: s.description,
      href: s.href || '/#services',
    }));

    const tips = healthTipsList.map((t) => ({
      type: 'Health Tip',
      id: t.id,
      title: t.title,
      subtitle: t.description,
      action: () => onSelectTip(t.id),
    }));

    const combined = [...prodItems, ...catItems, ...svcs, ...tips];
    if (!q) return [...catItems.slice(0, 4), ...prodItems.slice(0, 6)];
    return combined.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
    );
  }, [query, categories, products, onSelectCategory, onSelectTip]);

  return (
    <OverlayShell title="Search Medicsys Pharmacy" onClose={onClose}>
      <div style={{ position: 'relative' }}>
        <input
          type="search"
          className="form-input"
          aria-label="Search medicines, categories, services, or health tips"
          placeholder="Search medicines, categories, services, or health tips..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      <div className="tips-list">
        {results.length === 0 ? (
          <p className="benefit-card__desc">
            No matching products, categories, services, or wellness guides found.
          </p>
        ) : (
          results.slice(0, 16).map((item) => (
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
                  <span>Add</span>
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
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + Number(item.price || 0) * item.quantity,
    0
  );

  return (
    <OverlayShell title={`Your Cart (${totalCount})`} onClose={onClose} drawer>
      <div className="demo-notice">
        <strong>Store Pickup (₹0)</strong> or <strong>Satanpur Home Delivery</strong> (first 5 km
        FREE, then ₹20/km up to 15 km) available at checkout.
      </div>

      {items.length === 0 ? (
        <div style={{ textAlign: 'center', paddingBlock: 'var(--space-2xl)' }}>
          <div className="icon-circle" style={{ marginInline: 'auto', marginBottom: 'var(--space-md)' }}>
            <ShoppingBag size={24} />
          </div>
          <p className="benefit-card__title" style={{ marginBottom: 'var(--space-xs)' }}>
            Your cart is empty
          </p>
          <p className="benefit-card__desc">
            Browse any product category to add medicines or healthcare essentials to your cart.
          </p>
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
                      />
                    )}
                    <div>
                      <div className="tip-row-card__title">{item.name}</div>
                      <div className="tip-row-card__desc">
                        {item.category || item.categoryName} &bull;{' '}
                        <strong>₹{unitPrice.toFixed(2)}</strong> (Line: ₹{lineTotal.toFixed(2)})
                      </div>
                    </div>
                  </div>
                  <div className="qty-controls">
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={`Decrease ${item.name} quantity`}
                      onClick={() => onUpdateQty(item.id, -1)}
                    >
                      -
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={`Increase ${item.name} quantity`}
                      onClick={() => onUpdateQty(item.id, 1)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove ${item.name}`}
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
              <span className="benefit-card__desc">Items Subtotal</span>
              <strong className="tip-row-card__title">₹{subtotal.toFixed(2)}</strong>
            </div>
            <p className="benefit-card__desc" style={{ marginTop: '4px' }}>
              Choose Store Pickup or Satanpur Delivery &amp; Payment method on the next step.
            </p>
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', gap: 'var(--space-sm)' }}>
            <button type="button" className="btn btn--secondary" onClick={onClearCart}>
              Clear
            </button>
            <button
              type="button"
              className="btn btn--accent"
              onClick={onProceedToCheckout}
              style={{ flex: 1 }}
            >
              <span>Checkout (₹{subtotal.toFixed(2)})</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </OverlayShell>
  );
}

/**
 * Category Modal showing live Supabase / starter products with images & ₹ pricing
 */
export function CategoryModal({
  categoryId,
  categories = [],
  products = [],
  onAddToCart,
  onClose,
}) {
  const category = categories.find((c) => c.id === categoryId || c.slug === categoryId);
  if (!category) return null;

  const categoryProducts = products.filter(
    (p) =>
      p.categoryId === category.id ||
      p.categorySlug === category.slug ||
      p.categoryId === category.slug
  );

  const categoryTitle = category.name || category.title;
  const categoryImage = category.imageUrl || category.image;

  return (
    <OverlayShell title={categoryTitle} onClose={onClose}>
      <div className="product-card__visual">
        <span className="product-card__badge">{category.badge}</span>
        <img src={categoryImage} alt={categoryTitle} className="product-card__img" />
      </div>

      <p className="benefit-card__desc">{category.description || category.subtitle}</p>

      <div className="tips-list">
        {categoryProducts.length === 0 ? (
          <div className="demo-notice">
            No products available in <strong>{categoryTitle}</strong> yet. Please check back soon
            or explore other categories.
          </div>
        ) : (
          categoryProducts.map((product) => (
            <div key={product.id} className="cart-item-row">
              <div className="admin-row-with-thumb">
                <img
                  src={product.imageUrl || categoryImage}
                  alt={product.name}
                  className="cart-item-thumb"
                />
                <div>
                  <div className="tip-row-card__title">{product.name}</div>
                  <div className="tip-row-card__desc">
                    {product.packSize ? `${product.packSize} • ` : ''}
                    <strong>₹{Number(product.price).toFixed(2)}</strong>
                    {Number(product.mrp) > Number(product.price) && (
                      <span className="checkout-mrp-strike"> ₹{Number(product.mrp).toFixed(2)}</span>
                    )}
                    {product.requiresPrescription ? ' • Rx' : ''}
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
                <span>Add</span>
              </button>
            </div>
          ))
        )}
      </div>
    </OverlayShell>
  );
}

/**
 * Health Tip Detail Modal
 */
export function TipModal({ tipId, onClose }) {
  const tip = healthTipsList.find((t) => t.id === tipId);
  if (!tip) return null;

  return (
    <OverlayShell title={tip.title} onClose={onClose}>
      <p className="hero-description">{tip.description}</p>
      <p className="benefit-card__desc">{tip.fullNote}</p>
      <div className="demo-notice">
        Wellness Note: General lifestyle information only — consult a qualified
        healthcare professional for personal medical advice.
      </div>
      <button type="button" className="btn btn--primary" onClick={onClose}>
        Back to Health Tips
      </button>
    </OverlayShell>
  );
}

/**
 * Contact / Policy Notice Modal
 */
export function InfoPreviewModal({ mode, detailLabel, onClose }) {
  const [submitted, setSubmitted] = useState(false);

  if (mode === 'auth') {
    return (
      <OverlayShell title="Login / Sign Up" onClose={onClose}>
        <div className="demo-notice">
          Please use our dedicated Sign In and Sign Up pages with email verification.
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-sm)', flexWrap: 'wrap' }}>
          <AppLink to="/login" className="btn btn--primary" onClick={onClose}>
            Go to Login
          </AppLink>
          <AppLink to="/signup" className="btn btn--secondary" onClick={onClose}>
            Create Account
          </AppLink>
        </div>
      </OverlayShell>
    );
  }

  if (mode === 'contact') {
    return (
      <OverlayShell title="Contact Medicsys Pharmacy" onClose={onClose}>
        <div className="demo-notice">
          {companyInfo.supportHours} Support: <strong>{companyInfo.supportEmail}</strong>{' '}
          &bull; Grievance Officer: <strong>{companyInfo.grievanceOfficer.name}</strong> (
          {companyInfo.grievanceOfficer.email}) &bull; {companyInfo.address}
        </div>
        <form
          className="tips-list"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(true);
          }}
        >
          <input
            type="text"
            className="form-input"
            aria-label="Your full name"
            placeholder="Your full name"
            required
          />
          <input
            type="email"
            className="form-input"
            aria-label="Your email address"
            placeholder="Your email address"
            required
          />
          <textarea
            rows="3"
            className="form-input"
            aria-label="Your message for Medicsys Pharmacy support"
            placeholder="How can our pharmacy support team help you?"
            required
          />
          <button type="submit" className="btn btn--accent">
            Send Message
          </button>
          {submitted && (
            <p className="tip-row-card__action">
              Inquiry recorded! Our 24 x 7 Satanpur support desk will respond shortly.
            </p>
          )}
        </form>
      </OverlayShell>
    );
  }

  return (
    <OverlayShell title={detailLabel || 'Information'} onClose={onClose}>
      <p className="benefit-card__desc">
        This {detailLabel || 'document'} is reserved for Medicsys Pharmacy (medicsyspharmacy.in).
      </p>
      <button type="button" className="btn btn--primary" onClick={onClose}>
        Close
      </button>
    </OverlayShell>
  );
}
