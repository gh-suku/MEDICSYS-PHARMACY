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
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

/**
 * Dedicated Service & Healthcare Guidelines Page for:
 * `/otc-health-products`, `/wellness-nutrition`, `/baby-care-products`,
 * `/personal-care`, `/health-devices`.
 */
export function ServiceGuidePage({
  routePath,
  products = [],
  cartItems = [],
  onAddToCart,
  onUpdateQty,
}) {
  const { t } = useLanguage();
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
    return (matched.length > 0 ? matched : products).slice(0, 3);
  }, [products, guide]);

  const prefix = `guide.${guide.id}`;
  const titleLead = t(`${prefix}.titleLead`);
  const titleAccent = t(`${prefix}.titleAccent`);
  const subtitle = t(`${prefix}.subtitle`);
  const guidelines = guide.guidelines.map((item, idx) => ({
    title: t(`${prefix}.g${idx}T`),
    body: t(`${prefix}.g${idx}B`),
  }));
  const dosList = guide.dosList.map((_, idx) => t(`${prefix}.do${idx}`));
  const dontsList = guide.dontsList.map((_, idx) => t(`${prefix}.dont${idx}`));
  const redFlags = guide.redFlags.map((_, idx) => t(`${prefix}.rf${idx}`));
  const checklistItems = guide.checklistItems.map((_, idx) => t(`${prefix}.ch${idx}`));

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: t('common.home'), to: '/' },
            { label: `${titleLead} ${titleAccent}` },
          ]}
        />
        <div className="policy-header">
          <AppLink to="/#services" className="btn btn--secondary btn--sm" style={{ width: 'fit-content' }}>
            <ArrowLeft size={15} aria-hidden="true" />
            {t('common.backToServices')}
          </AppLink>

          <span className="eyebrow-badge">
            <IconGlyph name={guide.icon} size={15} />
            {t(`${prefix}.badge`)}
          </span>

          <h1 className="page-title">
            {titleLead} <span className="text-accent">{titleAccent}</span>
          </h1>

          <p className="section-subtitle">{subtitle}</p>

          <div className="policy-pills" role="navigation" aria-label={t('nav.primaryAria')}>
            {pharmacyServices.map((svc) => (
              <AppLink
                key={svc.id}
                to={svc.href}
                className={`policy-pill-link ${
                  routePath === svc.href ? 'policy-pill-link--active' : ''
                }`}
              >
                {t(`service.${svc.id}.title`)}
              </AppLink>
            ))}
          </div>
        </div>

        <div className="checkout-layout">
          <div className="checkout-main-col">
            <AeoKeyFacts
              id={`${guide.id}-facts`}
              eyebrow={t('guidePage.aeoEyebrow')}
              question={t('guidePage.aeoQ', { title: `${titleLead} ${titleAccent}` })}
              directAnswer={subtitle}
              facts={[
                { label: t('guidePage.factStore'), value: companyInfo.address },
                { label: t('guidePage.factDelivery'), value: t('guidePage.factDeliveryV') },
                {
                  label: t('guidePage.factHelp'),
                  value: t('guidePage.factHelpV', {
                    pharmacist: companyInfo.regulatory.pharmacistNameAndReg,
                    phone: companyInfo.phone,
                  }),
                },
              ]}
            />

            <div className="policy-sections">
              {guidelines.map((item) => (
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
                  {t('guidePage.dosTitle')}
                </span>
                <ul className="guide-bullet-list">
                  {dosList.map((line) => (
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
                  {t('guidePage.dontsTitle')}
                </span>
                <ul className="guide-bullet-list">
                  {dontsList.map((line) => (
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
                {t('guidePage.safetyNotice')}
              </span>
              <h2 className="policy-clause-card__title" style={{ marginTop: 'var(--space-xs)' }}>
                {t(`${prefix}.rfTitle`)}
              </h2>
              <ul className="guide-bullet-list">
                {redFlags.map((flag) => (
                  <li key={flag}>
                    <AlertTriangle size={15} className="text-accent" aria-hidden="true" />
                    <span>{flag}</span>
                  </li>
                ))}
              </ul>
              <div className="services-cta-group" style={{ marginTop: 'var(--space-sm)' }}>
                <AppLink to={guide.primaryAction.to} className="btn btn--accent btn--sm">
                  <span>{t(`${prefix}.pAction`)}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </AppLink>
                <AppLink to={guide.secondaryAction.to} className="btn btn--secondary btn--sm">
                  <span>{t(`${prefix}.sAction`)}</span>
                </AppLink>
              </div>
            </div>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <ClipboardList size={14} aria-hidden="true" />
                {t('guidePage.checkTitle', {
                  done: completedCount,
                  total: guide.checklistItems.length,
                })}
              </span>
              <h2 className="auth-card__title">{t('guidePage.beforeUsing')}</h2>
              <p className="benefit-card__desc">{t('guidePage.tapCheck')}</p>

              <div className="tips-list">
                {checklistItems.map((label, idx) => (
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

              <div className="demo-notice">{t('guidePage.haveRx')}</div>
              <AppLink to="/prescription-medicines" className="btn btn--primary btn--sm">
                <Pill size={15} aria-hidden="true" />
                <span>{t('common.uploadRx')}</span>
              </AppLink>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ShieldCheck size={15} className="text-primary-brand" aria-hidden="true" />
                <span className="benefit-card__desc">{t('guidePage.disclaimer')}</span>
              </div>
            </div>
          </aside>
        </div>

        {matchingProducts.length > 0 && (
          <div style={{ marginTop: 'var(--space-2xl)' }}>
            <div className="products-top-row">
              <div className="section-header" style={{ marginBottom: 0 }}>
                <span className="eyebrow-badge">{t('guidePage.relatedBadge')}</span>
                <h2 className="section-title">
                  {t('guidePage.relatedLead')}{' '}
                  <span className="text-accent">{t('guidePage.relatedAccent')}</span>
                </h2>
              </div>
              <AppLink to="/products" className="btn btn--primary btn--sm">
                <span>{t('common.browseAllProducts')}</span>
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
