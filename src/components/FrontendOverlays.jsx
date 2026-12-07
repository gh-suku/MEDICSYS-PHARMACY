import React, { useMemo, useState } from 'react';
import { Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  companyInfo,
  healthTipsList,
  pharmacyServices,
  productCategories,
} from '../data/siteData';
import { useRouter } from '../router/RouterContext';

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
 * Interactive Search Modal across categories, services, and health tips
 */
export function SearchModal({ onClose, onSelectCategory, onSelectTip }) {
  const { navigate } = useRouter();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cats = productCategories.map((c) => ({
      type: 'Category',
      id: c.id,
      title: c.title,
      subtitle: c.subtitle,
      action: () => onSelectCategory(c.id),
    }));
    const svcs = pharmacyServices.map((s) => ({
      type: 'Service',
      id: s.id,
      title: s.title,
      subtitle: s.description,
      href: '/#services',
    }));
    const tips = healthTipsList.map((t) => ({
      type: 'Health Tip',
      id: t.id,
      title: t.title,
      subtitle: t.description,
      action: () => onSelectTip(t.id),
    }));

    const combined = [...cats, ...svcs, ...tips];
    if (!q) return combined.slice(0, 8);
    return combined.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
    );
  }, [query, onSelectCategory, onSelectTip]);

  return (
    <OverlayShell title="Search Medicsys Pharmacy" onClose={onClose}>
      <div style={{ position: 'relative' }}>
        <input
          type="search"
          className="form-input"
          placeholder="Search product categories, services, or health tips..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      <div className="tips-list">
        {results.length === 0 ? (
          <p className="benefit-card__desc">
            No matching categories, services, or wellness guides found.
          </p>
        ) : (
          results.map((item) => (
            <button
              key={`${item.type}-${item.id}`}
              type="button"
              className="tip-row-card"
              onClick={() => {
                onClose();
                if (item.action) {
                  item.action();
                } else if (item.href) {
                  navigate(item.href);
                }
              }}
            >
              <div>
                <div className="tip-row-card__title">{item.title}</div>
                <div className="tip-row-card__desc">{item.subtitle}</div>
              </div>
              <span className="eyebrow-badge">{item.type}</span>
            </button>
          ))
        )}
      </div>
    </OverlayShell>
  );
}

/**
 * Slide-Over Frontend Shopping Cart Drawer
 */
export function CartDrawer({
  items,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onClose,
}) {
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <OverlayShell title={`Your Cart (${totalCount})`} onClose={onClose} drawer>
      <div className="demo-notice">
        Frontend Preview: Cart interactions work locally in your browser. Checkout and
        order processing APIs are not connected yet.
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
            Browse any product category to preview adding items to your cart.
          </p>
        </div>
      ) : (
        <>
          <div className="tips-list">
            {items.map((item) => (
              <div key={item.id} className="cart-item-row">
                <div>
                  <div className="tip-row-card__title">{item.name}</div>
                  <div className="tip-row-card__desc">{item.category}</div>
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
            ))}
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', gap: 'var(--space-sm)' }}>
            <button type="button" className="btn btn--secondary" onClick={onClearCart}>
              Clear Cart
            </button>
            <button type="button" className="btn btn--accent" onClick={onClose} style={{ flex: 1 }}>
              Continue Browsing
            </button>
          </div>
        </>
      )}
    </OverlayShell>
  );
}

/**
 * Category Preview Modal (allows adding placeholder category items to cart UI)
 */
export function CategoryModal({ categoryId, onAddToCart, onClose }) {
  const category = productCategories.find((c) => c.id === categoryId);
  if (!category) return null;

  return (
    <OverlayShell title={category.title} onClose={onClose}>
      <div className="product-card__visual">
        <span className="product-card__badge">{category.badge}</span>
        <img src={category.image} alt={category.title} className="product-card__img" />
      </div>

      <p className="benefit-card__desc">{category.subtitle}</p>

      <div className="demo-notice">
        Placeholder category preview — verified product listings and pricing will be
        loaded once backend catalog APIs are integrated.
      </div>

      <div className="tips-list">
        {category.sampleItems.map((sampleName, idx) => (
          <div key={sampleName} className="cart-item-row">
            <div>
              <div className="tip-row-card__title">{sampleName}</div>
              <div className="tip-row-card__desc">{category.title}</div>
            </div>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() =>
                onAddToCart({
                  id: `${category.id}-${idx}`,
                  name: sampleName,
                  category: category.title,
                })
              }
            >
              <Plus size={15} />
              Add
            </button>
          </div>
        ))}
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
 * Frontend-Only Auth / Contact / Policy Notice Modal
 */
export function InfoPreviewModal({ mode, detailLabel, onClose }) {
  const [submitted, setSubmitted] = useState(false);

  if (mode === 'auth') {
    return (
      <OverlayShell title="Login / Sign Up" onClose={onClose}>
        <div className="demo-notice">
          Frontend Preview: User accounts and authentication are not active yet.
        </div>
        <form
          className="tips-list"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(true);
          }}
        >
          <input type="email" className="form-input" placeholder="Email address" required />
          <input type="password" className="form-input" placeholder="Password" required />
          <button type="submit" className="btn btn--primary">
            Preview Sign In
          </button>
          {submitted && (
            <p className="tip-row-card__action">
              Authentication preview submitted (no backend connected).
            </p>
          )}
        </form>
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
          <input type="text" className="form-input" placeholder="Your full name" required />
          <input type="email" className="form-input" placeholder="Your email address" required />
          <textarea
            rows="3"
            className="form-input"
            placeholder="How can our pharmacy support team help you?"
            required
          />
          <button type="submit" className="btn btn--accent">
            Send Preview Message
          </button>
          {submitted && (
            <p className="tip-row-card__action">
              Inquiry preview recorded locally (backend messaging not connected yet).
            </p>
          )}
        </form>
      </OverlayShell>
    );
  }

  return (
    <OverlayShell title={detailLabel || 'Information'} onClose={onClose}>
      <p className="benefit-card__desc">
        This {detailLabel || 'document'} placeholder is reserved for Medicsys Pharmacy
        (medicsyspharmacy.in) legal and policy details prior to production backend launch.
      </p>
      <button type="button" className="btn btn--primary" onClick={onClose}>
        Close
      </button>
    </OverlayShell>
  );
}
