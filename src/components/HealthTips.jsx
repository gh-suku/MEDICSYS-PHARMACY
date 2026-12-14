import React, { useState } from 'react';
import { ArrowRight, ChevronDown, Sparkles } from 'lucide-react';
import { assets } from '../assets/images';
import { healthTipsList } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { IconGlyph } from './IconGlyph';

/**
 * Section 5 — Health Tips / Wellness
 * Clean split header aligned on desktop & mobile, compact cards with a "See more"
 * caption toggle and a crisp "Read More" link to indexable `/health-tips/:slug` guides.
 */
export function HealthTips() {
  const [expandedTips, setExpandedTips] = useState({});

  const toggleNote = (id) => {
    setExpandedTips((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section id="health-tips" className="section section--soft">
      <div className="container">
        <div className="products-top-row">
          <div className="section-header">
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
                        <span className="card-pill-tag">{tip.tag}</span>
                      </div>
                      <h3 className="tip-row-card__title">{tip.title}</h3>
                      <p className="tip-row-card__desc">{tip.description}</p>
                      <p className="tip-row-card__note" hidden={!isExpanded}>
                        {tip.fullNote}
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
                      <span>{isExpanded ? 'See less' : 'See more'}</span>
                      <ChevronDown
                        size={13}
                        aria-hidden="true"
                        className={isExpanded ? 'faq-chevron-flip' : ''}
                      />
                    </button>

                    <AppLink to={tip.href} className="tip-row-card__action">
                      <span>Read More</span>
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
