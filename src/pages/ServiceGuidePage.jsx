import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Pill,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { AeoKeyFacts } from '../components/AeoKeyFacts';
import { ProductCard } from '../components/ProductCard';
import { IconGlyph } from '../components/IconGlyph';
import { SERVICE_GUIDES } from '../data/serviceGuidesData';
import { companyInfo, pharmacyServices } from '../data/siteData';
import { AppLink } from '../router/RouterContext';

/**
 * Dedicated Service & Healthcare Guidelines Page for:
 * - `/otc-health-products`
 * - `/wellness-nutrition`
 * - `/baby-care-products`
 * - `/personal-care`
 * - `/health-devices`
 */
export function ServiceGuidePage({
  routePath,
  products = [],
  cartItems = [],
  onAddToCart,
  onUpdateQty,
}) {
  const guide = SERVICE_GUIDES[routePath] || SERVICE_GUIDES['/otc-health-products'];
  const [checkedMap, setCheckedMap] = useState({});

  const toggleChecklist = (idx) => {
    setCheckedMap((prev) => ({
      ...prev,
      [guide.id]: {
        ...(prev[guide.id] || {}),
        [idx]: !prev[guide.id]?.[idx],
      },
    }));
  };

  const checkedForGuide = checkedMap[guide.id] || {};
  const completedCount = guide.checklistItems.filter((_, i) => checkedForGuide[i]).length;

  const cartQtyById = useMemo(() => {
    const map = new Map();
    for (const item of cartItems) {
      map.set(item.id, item.quantity);
    }
    return map;
  }, [cartItems]);

  const matchingProducts = useMemo(() => {
    if (!Array.isArray(products) || products.length === 0) return [];
    const matched = products.filter((p) => {
      const hay = `${p.name || ''} ${p.categoryName || ''} ${p.dosageForm || ''} ${p.description || ''}`.toLowerCase();
      return guide.keywords.some((kw) => hay.includes(kw));
    });
    return (matched.length > 0 ? matched : products).slice(0, 4);
  }, [products, guide]);

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: `${guide.titleLead} ${guide.titleAccent}` },
          ]}
        />
        <div className="policy-header">
          <AppLink to="/#services" className="btn btn--secondary btn--sm" style={{ width: 'fit-content' }}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Services
          </AppLink>

          <span className="eyebrow-badge">
            <IconGlyph name={guide.icon} size={15} />
            {guide.badge}
          </span>

          <h1 className="page-title">
            {guide.titleLead} <span className="text-accent">{guide.titleAccent}</span>
          </h1>

          <p className="section-subtitle">{guide.subtitle}</p>

          <div className="policy-pills" role="navigation" aria-label="Pharmacy Services Navigation">
            {pharmacyServices.map((svc) => (
              <AppLink
                key={svc.id}
                to={svc.href}
                className={`policy-pill-link ${
                  routePath === svc.href ? 'policy-pill-link--active' : ''
                }`}
              >
                {svc.title}
              </AppLink>
            ))}
          </div>
        </div>

        <div className="checkout-layout">
          <div className="checkout-main-col">
            <AeoKeyFacts
              id={`${guide.id}-facts`}
              eyebrow="Quick Summary & Local Availability"
              question={`What should patients know about ${guide.titleLead} ${guide.titleAccent}?`}
              directAnswer={guide.subtitle}
              facts={[
                { label: 'Store Counter', value: companyInfo.address },
                { label: 'Local Delivery', value: 'Free Counter Pickup or Satanpur ≤ 15 km (first 5 km free, then ₹20/km)' },
                {
                  label: 'Pharmacist Help',
                  value: `${companyInfo.regulatory.pharmacistNameAndReg} — Available daily 8:00 AM to 10:00 PM at ${companyInfo.phone}`,
                },
              ]}
            />

            <div className="policy-sections">
              {guide.guidelines.map((item) => (
                <article key={item.title} className="card policy-clause-card">
                  <h2 className="policy-clause-card__title">{item.title}</h2>
                  <p className="policy-clause-card__body">{item.body}</p>
                </article>
              ))}
            </div>

            <div className="guide-compare-grid">
              <div className="card guide-compare-card">
                <span className="eyebrow-badge">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Recommended Practices (Do&apos;s)
                </span>
                <ul className="guide-bullet-list">
                  {guide.dosList.map((line) => (
                    <li key={line}>
                      <CheckCircle2 size={15} className="text-primary-brand" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="card guide-compare-card">
                <span className="admin-badge-dummy">
                  <XCircle size={14} aria-hidden="true" />
                  Avoid These Mistakes (Don&apos;ts)
                </span>
                <ul className="guide-bullet-list">
                  {guide.dontsList.map((line) => (
                    <li key={line}>
                      <XCircle size={15} className="text-accent" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="card policy-clause-card">
              <span className="admin-badge-dummy" style={{ width: 'fit-content' }}>
                <AlertTriangle size={14} aria-hidden="true" />
                Safety Notice
              </span>
              <h2 className="policy-clause-card__title" style={{ marginTop: 'var(--space-xs)' }}>
                {guide.redFlagsTitle}
              </h2>
              <ul className="guide-bullet-list">
                {guide.redFlags.map((flag) => (
                  <li key={flag}>
                    <AlertTriangle size={15} className="text-accent" aria-hidden="true" />
                    <span>{flag}</span>
                  </li>
                ))}
              </ul>
              <div className="services-cta-group" style={{ marginTop: 'var(--space-sm)' }}>
                <AppLink to={guide.primaryAction.to} className="btn btn--accent btn--sm">
                  <span>{guide.primaryAction.label}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </AppLink>
                <AppLink to={guide.secondaryAction.to} className="btn btn--secondary btn--sm">
                  <span>{guide.secondaryAction.label}</span>
                </AppLink>
              </div>
            </div>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <ClipboardList size={14} aria-hidden="true" />
                Quick Safety Self-Check ({completedCount}/{guide.checklistItems.length})
              </span>
              <h2 className="auth-card__title">Before Using Any Product</h2>
              <p className="benefit-card__desc">
                Tap each checkpoint below before taking or applying a new product at home.
              </p>

              <div className="tips-list">
                {guide.checklistItems.map((label, idx) => (
                  <label key={label} className="cart-item-row" style={{ cursor: 'pointer' }}>
                    <span className="tip-row-card__desc" style={{ flex: 1 }}>
                      {label}
                    </span>
                    <input
                      type="checkbox"
                      className="consent-checkbox"
                      checked={Boolean(checkedForGuide[idx])}
                      onChange={() => toggleChecklist(idx)}
                    />
                  </label>
                ))}
              </div>

              <div className="demo-notice">
                Have a doctor&apos;s prescription instead? Upload it directly to our pharmacy team.
              </div>
              <AppLink to="/prescription-medicines" className="btn btn--primary btn--sm">
                <Pill size={15} aria-hidden="true" />
                <span>Upload Prescription (Rx)</span>
              </AppLink>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ShieldCheck size={15} className="text-primary-brand" aria-hidden="true" />
                <span className="benefit-card__desc">
                  General wellness guidance — consult a qualified physician for personal medical care.
                </span>
              </div>
            </div>
          </aside>
        </div>

        {matchingProducts.length > 0 && (
          <div style={{ marginTop: 'var(--space-2xl)' }}>
            <div className="products-top-row">
              <div className="section-header" style={{ marginBottom: 0 }}>
                <span className="eyebrow-badge">Storefront Selection</span>
                <h2 className="section-title">
                  Related <span className="text-accent">Pharmacy Products</span>
                </h2>
              </div>
              <AppLink to="/products" className="btn btn--primary btn--sm">
                <span>Browse All Products</span>
                <ArrowRight size={15} aria-hidden="true" />
              </AppLink>
            </div>
            <div className="sku-grid">
              {matchingProducts.map((product) => (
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
        )}
      </div>
    </section>
  );
}
