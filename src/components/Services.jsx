import React from 'react';
import { Activity, ArrowUpRight, FlaskConical, QrCode, ShieldCheck, Stethoscope, Syringe, Truck } from 'lucide-react';
import { assets } from '../assets/images';
import { pharmacyServices } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { IconGlyph } from './IconGlyph';

/**
 * Section 3 — Pharmacy Services, Doctor Consultancy & Lab Tests
 */
export function Services({ canScanQr = false }) {
  const { t } = useLanguage();

  return (
    <section id="services" className="section section--soft">
      <div className="container">
        <div className="services-top-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <span className="eyebrow-badge">{t('services.badge')}</span>
            <h2 className="section-title">
              {t('services.titleLead')}{' '}
              <span className="text-accent">{t('services.titleAccent')}</span>
            </h2>
            <p className="section-subtitle">{t('services.subtitle')}</p>
          </div>

          <div className="services-cta-group">
            <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
              <Stethoscope size={16} aria-hidden="true" />
              <span>{t('common.bookDoctor')}</span>
            </AppLink>
            <AppLink to="/lab-tests" className="btn btn--accent btn--sm">
              <FlaskConical size={16} aria-hidden="true" />
              <span>{t('common.bookLabTests')}</span>
            </AppLink>
            <AppLink to="/physiotherapy" className="btn btn--secondary btn--sm">
              <Activity size={16} aria-hidden="true" />
              <span>{t('common.bookPhysio')}</span>
            </AppLink>
            <AppLink to="/vaccination" className="btn btn--secondary btn--sm">
              <Syringe size={16} aria-hidden="true" />
              <span>{t('common.bookVaccination')}</span>
            </AppLink>
            <AppLink to="/satanpur-delivery" className="btn btn--secondary btn--sm">
              <Truck size={16} aria-hidden="true" />
              <span>{t('services.deliveryGuideBtn')}</span>
            </AppLink>
            {canScanQr && (
              <AppLink to="/scan-qr" className="btn btn--secondary btn--sm">
                <QrCode size={16} aria-hidden="true" />
                <span>{t('services.qrDeskBtn')}</span>
              </AppLink>
            )}
          </div>
        </div>

        <div className="services-layout">
          <div className="services-grid">
            {pharmacyServices.map((service) => (
              <article key={service.id} className="card service-card">
                <div className="card-top-row">
                  <div className="icon-circle">
                    <IconGlyph name={service.icon} size={22} />
                  </div>
                  <span className="card-pill-tag">{t(`service.${service.id}.tag`)}</span>
                </div>
                <h3 className="service-card__title">{t(`service.${service.id}.title`)}</h3>
                <p className="service-card__desc">{t(`service.${service.id}.desc`)}</p>
                <AppLink to={service.href || '/products'} className="service-card__link">
                  <span>{t(`service.${service.id}.cta`) || t('services.explore')}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </AppLink>
              </article>
            ))}
          </div>

          <div className="services-family-panel">
            <div className="services-family-panel__frame">
              <picture>
                <source srcSet="/images/family-health.avif" type="image/avif" />
                <source srcSet="/images/family-health.webp" type="image/webp" />
                <img
                  src={assets.family}
                  width={543}
                  height={324}
                  alt={t('services.familyImgAlt')}
                  className="services-family-panel__img"
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
            <div className="trust-pill-badge">
              <ShieldCheck size={18} className="text-primary-brand" aria-hidden="true" />
              <span>{t('services.familyBadge')}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
