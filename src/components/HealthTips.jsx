import React from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { assets } from '../assets/images';
import { healthTipsList } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { IconGlyph } from './IconGlyph';

/**
 * Section 5 — Health Tips / Wellness
 * Direct crawlable links to indexable `/health-tips/:slug` wellness articles.
 */
export function HealthTips() {
  return (
    <section id="health-tips" className="section section--soft">
      <div className="container">
        <div className="section-header section-header--split">
          <div>
            <span className="eyebrow-badge">Health Tips</span>
            <h2 className="section-title">
              Live Healthy, <span className="text-accent">Live Better</span>
            </h2>
            <p className="section-subtitle">
              Practical wellness habits and pharmacist-curated health guides.
            </p>
          </div>
          <AppLink to="/health-tips" className="btn btn--secondary btn--sm">
            <span>View All Guides</span>
            <ArrowRight size={15} aria-hidden="true" />
          </AppLink>
        </div>

        <div className="tips-layout">
          <div className="tips-list">
            {healthTipsList.map((tip) => (
              <AppLink
                key={tip.id}
                to={tip.href}
                className="tip-row-card"
              >
                <div className="tip-row-card__left">
                  <span className="icon-circle">
                    <IconGlyph name={tip.icon} size={22} />
                  </span>
                  <div>
                    <div className="tip-row-card__meta">
                      <span className="card-pill-tag">{tip.tag}</span>
                    </div>
                    <h3 className="tip-row-card__title">{tip.title}</h3>
                    <p className="tip-row-card__desc">{tip.description}</p>
                    <p className="tip-row-card__note">{tip.fullNote}</p>
                  </div>
                </div>

                <span className="tip-row-card__action">
                  Read Full Guide
                  <ArrowRight size={15} aria-hidden="true" />
                </span>
              </AppLink>
            ))}
          </div>

          <div className="tips-visual-frame">
            <div className="tips-visual-card">
              <img
                src={assets.healthTips.wellnessBanner}
                width={360}
                height={320}
                alt="Heart health pulse, stethoscope, and fresh wellness leaf artwork"
                className="tips-visual-card__img"
                loading="lazy"
                decoding="async"
              />
              <div className="tips-visual-card__caption">
                <Sparkles size={15} className="text-primary-brand" aria-hidden="true" />
                <span>Everyday Wellness Habits</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
