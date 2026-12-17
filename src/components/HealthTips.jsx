import React, { useState } from 'react';
import { ArrowRight, ChevronDown, Sparkles } from 'lucide-react';
import { assets } from '../assets/images';
import { healthTipsList } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { IconGlyph } from './IconGlyph';

/**
 * Section 5 — Health Tips / Wellness
 */
export function HealthTips() {
  const { t } = useLanguage();
  const [expandedTips, setExpandedTips] = useState({});

  const toggleNote = (id) => {
    setExpandedTips((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section id="health-tips" className="section section--soft">
      <div className="container">
        <div className="products-top-row">
          <div className="section-header">
            <span className="eyebrow-badge">{t('tips.badge')}</span>
            <h2 className="section-title">
              {t('tips.titleLead')} <span className="text-accent">{t('tips.titleAccent')}</span>
            </h2>
            <p className="section-subtitle">{t('tips.subtitle')}</p>
          </div>

          <AppLink to="/health-tips" className="btn btn--secondary btn--sm">
            <span>{t('tips.viewAll')}</span>
            <ArrowRight size={15} aria-hidden="true" />
          </AppLink>
        </div>

        <div className="tips-layout">
          <div className="tips-list">
            {healthTipsList.map((tip) => {
              const isExpanded = Boolean(expandedTips[tip.id]);
              return (
                <article key={tip.id} className="tip-row-card">
                  <div className="tip-row-card__left">
                    <span className="icon-circle">
                      <IconGlyph name={tip.icon} size={22} />
                    </span>
                    <div className="tip-row-card__body">
                      <div className="tip-row-card__meta">
                        <span className="card-pill-tag">{t(`tip.${tip.id}.tag`)}</span>
                      </div>
                      <h3 className="tip-row-card__title">{t(`tip.${tip.id}.title`)}</h3>
                      <p className="tip-row-card__desc">{t(`tip.${tip.id}.desc`)}</p>
                      <p className="tip-row-card__note" hidden={!isExpanded}>
                        {t(`tip.${tip.id}.note`)}
                      </p>
                    </div>
                  </div>

                  <div className="tip-row-card__actions">
                    <button
                      type="button"
                      className="tip-see-more-btn"
                      aria-expanded={isExpanded}
                      onClick={() => toggleNote(tip.id)}
                    >
                      <span>{isExpanded ? t('common.seeLess') : t('common.seeMore')}</span>
                      <ChevronDown
                        size={13}
                        aria-hidden="true"
                        className={isExpanded ? 'faq-chevron-flip' : ''}
                      />
                    </button>

                    <AppLink to={tip.href} className="tip-row-card__action">
                      <span>{t('common.readMore')}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </AppLink>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="tips-visual-frame">
            <div className="tips-visual-card">
              <img
                src={assets.healthTips.wellnessBanner}
                width={360}
                height={320}
                alt={t('tips.imgAlt')}
                className="tips-visual-card__img"
                loading="lazy"
                decoding="async"
              />
              <div className="tips-visual-card__caption">
                <Sparkles size={15} className="text-primary-brand" aria-hidden="true" />
                <span>{t('tips.caption')}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
