import React from 'react';
import { ArrowRight, MessageCircle } from 'lucide-react';
import { assets } from '../assets/images';
import { whyChooseBenefits } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { IconGlyph } from './IconGlyph';

/**
 * Section 2 — Why Choose Medicsys Pharmacy?
 */
export function WhyChooseUs() {
  const { t } = useLanguage();

  return (
    <section id="why-choose-us" className="section">
      <div className="container">
        <div className="section-header section-header--center">
          <span className="eyebrow-badge">{t('why.badge')}</span>
          <h2 className="section-title">
            {t('why.titleLead')} <span className="text-accent">{t('why.titleAccent')}</span>
          </h2>
          <p className="section-subtitle">{t('why.subtitle')}</p>
        </div>

        <div className="benefits-grid">
          {whyChooseBenefits.map((benefit) => (
            <article key={benefit.id} className="card benefit-card">
              <div className="card-top-row">
                <div className="icon-circle">
                  <IconGlyph name={benefit.icon} size={24} />
                </div>
                <span className="card-pill-tag">{t(`why.${benefit.id}.tag`)}</span>
              </div>
              <h3 className="benefit-card__title">{t(`why.${benefit.id}.title`)}</h3>
              <p className="benefit-card__desc">{t(`why.${benefit.id}.desc`)}</p>
            </article>
          ))}
        </div>

        <div id="support-banner" className="support-banner">
          <div className="support-banner__content">
            <span className="eyebrow-badge">
              <MessageCircle size={15} aria-hidden="true" />
              {t('why.support.badge')}
            </span>
            <h3 className="support-banner__title">{t('why.support.title')}</h3>
            <p className="support-banner__text">{t('why.support.desc')}</p>
            <div className="support-banner__actions">
              <AppLink to="/contact" className="btn btn--accent">
                {t('why.support.contactUs')}
                <ArrowRight size={17} aria-hidden="true" />
              </AppLink>
              <a href="#faq" className="btn btn--secondary">
                {t('why.support.viewFaqs')}
              </a>
            </div>
          </div>

          <div className="support-banner__media">
            <div className="support-banner__visual-card">
              <picture>
                <source srcSet="/images/medicine-bottle.avif" type="image/avif" />
                <source srcSet="/images/medicine-bottle.webp" type="image/webp" />
                <img
                  src={assets.supportMedicine}
                  width={512}
                  height={252}
                  alt={t('why.support.imgAlt')}
                  className="support-banner__img"
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
