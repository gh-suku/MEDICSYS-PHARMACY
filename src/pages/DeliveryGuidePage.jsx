import React from 'react';
import {
  ArrowRight,
  Clock,
  FlaskConical,
  MapPin,
  Pill,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';
import { AeoKeyFacts } from '../components/AeoKeyFacts';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LocalNapBlock } from '../components/LocalNapBlock';
import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

/**
 * Dedicated Satanpur Delivery & Ordering Summary Page (`/satanpur-delivery`).
 */
export function DeliveryGuidePage() {
  const { t } = useLanguage();

  const distanceSlabs = [
    {
      distance: t('delivery.slab0'),
      village: t('delivery.slab0Scope'),
      fee: t('delivery.slab0Fee'),
    },
    {
      distance: t('delivery.slab5', { freeKm: DELIVERY_CONFIG.freeDistanceKm }),
      village: t('common.satanpurOnly'),
      fee: t('delivery.slab5Fee'),
    },
    {
      distance: t('delivery.slabKm', { km: 6 }),
      village: t('common.satanpurOnly'),
      fee: `₹${calculateDeliveryFeeInr(6)}`,
    },
    {
      distance: t('delivery.slabKm', { km: 8 }),
      village: t('common.satanpurOnly'),
      fee: `₹${calculateDeliveryFeeInr(8)}`,
    },
    {
      distance: t('delivery.slabKm', { km: 10 }),
      village: t('common.satanpurOnly'),
      fee: `₹${calculateDeliveryFeeInr(10)}`,
    },
    {
      distance: t('delivery.slabKm', { km: 12 }),
      village: t('common.satanpurOnly'),
      fee: `₹${calculateDeliveryFeeInr(12)}`,
    },
    {
      distance: t('delivery.slabMax', { maxKm: DELIVERY_CONFIG.maxDistanceKm }),
      village: t('common.satanpurOnly'),
      fee: `₹${calculateDeliveryFeeInr(DELIVERY_CONFIG.maxDistanceKm)}`,
    },
  ];

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: t('common.home'), to: '/' },
            { label: t('delivery.breadcrumb') },
          ]}
        />

        <div className="policy-header">
          <span className="eyebrow-badge">
            <Truck size={15} aria-hidden="true" />
            {t('delivery.badge')}
          </span>
          <h1 className="page-title">
            {t('delivery.titleLead')}{' '}
            <span className="text-accent">{t('delivery.titleAccent')}</span>
          </h1>
          <p className="section-subtitle">
            {t('delivery.subtitle', {
              maxKm: DELIVERY_CONFIG.maxDistanceKm,
              freeKm: DELIVERY_CONFIG.freeDistanceKm,
              rate: DELIVERY_CONFIG.ratePerKmInr,
            })}
          </p>
        </div>

        <div className="checkout-layout">
          <div className="checkout-main-col">
            <AeoKeyFacts
              id="satanpur-delivery-summary"
              eyebrow={t('delivery.badge')}
              question={t('delivery.aeoQ')}
              directAnswer={t('delivery.aeoA', {
                village: DELIVERY_CONFIG.allowedVillage,
                maxKm: DELIVERY_CONFIG.maxDistanceKm,
                street: companyInfo.streetAddress,
                freeKm: DELIVERY_CONFIG.freeDistanceKm,
                rate: DELIVERY_CONFIG.ratePerKmInr,
              })}
              facts={[
                { label: t('delivery.f1L'), value: t('delivery.f1V') },
                { label: t('delivery.f2L'), value: t('delivery.f2V') },
                { label: t('delivery.f3L'), value: t('delivery.f3V') },
                { label: t('delivery.f4L'), value: t('delivery.f4V') },
              ]}
              stepsHeading={t('delivery.stepsHeading')}
              steps={[
                { title: t('delivery.s1T'), detail: t('delivery.s1D') },
                { title: t('delivery.s2T'), detail: t('delivery.s2D') },
                { title: t('delivery.s3T'), detail: t('delivery.s3D') },
                { title: t('delivery.s4T'), detail: t('delivery.s4D') },
              ]}
              collapsible={false}
            />

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('delivery.tableTitle')}</h2>
              <p className="policy-clause-card__body">
                {t('delivery.tableDesc', {
                  freeKm: DELIVERY_CONFIG.freeDistanceKm,
                  rate: DELIVERY_CONFIG.ratePerKmInr,
                  maxKm: DELIVERY_CONFIG.maxDistanceKm,
                  village: DELIVERY_CONFIG.allowedVillage,
                })}
              </p>
              <div className="aeo-key-facts__table-wrap" style={{ marginTop: 'var(--space-sm)' }}>
                <table className="aeo-key-facts__table">
                  <thead>
                    <tr>
                      <th>{t('delivery.thDist')}</th>
                      <th>{t('delivery.thScope')}</th>
                      <th>{t('delivery.thFee')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {distanceSlabs.map((row) => (
                      <tr key={row.distance}>
                        <th scope="row">{row.distance}</th>
                        <td>{row.village}</td>
                        <td>{row.fee}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Store size={14} aria-hidden="true" />
                {t('delivery.sideBadge')}
              </span>
              <h2 className="auth-card__title">{t('delivery.sideTitle')}</h2>
              <LocalNapBlock compact />
              <div className="aeo-sidebar-actions">
                <AppLink to="/products" className="btn btn--primary btn--sm">
                  <ShoppingBag size={15} aria-hidden="true" />
                  <span>{t('common.browseProducts')}</span>
                </AppLink>
                <AppLink to="/prescription-medicines" className="btn btn--accent btn--sm">
                  <Pill size={15} aria-hidden="true" />
                  <span>{t('common.uploadRx')}</span>
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                  <FlaskConical size={15} aria-hidden="true" />
                  <span>{t('delivery.bookLabHome')}</span>
                </AppLink>
                <AppLink to="/shipping-policy" className="service-card__link">
                  <span>{t('footer.link.shippingPolicy')}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </AppLink>
                <AppLink to="/refund-policy" className="service-card__link">
                  <span>{t('delivery.refundLink')}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </AppLink>
              </div>
              <div className="aeo-brief-card__verify" style={{ marginTop: 'var(--space-sm)' }}>
                <Clock size={14} className="text-primary-brand" aria-hidden="true" />
                <span>{t('common.openingHours')}</span>
              </div>
              <div className="aeo-brief-card__verify">
                <MapPin size={14} className="text-primary-brand" aria-hidden="true" />
                <span>{companyInfo.locality}</span>
              </div>
              <div className="aeo-brief-card__verify">
                <ShieldCheck size={14} className="text-primary-brand" aria-hidden="true" />
                <span>{t('delivery.batchCheck')}</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
