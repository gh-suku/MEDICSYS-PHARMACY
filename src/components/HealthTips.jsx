import React from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { assets } from '../assets/images';
import { healthTipsList } from '../data/siteData';
import { IconGlyph } from './IconGlyph';

/**
 * Section 5 — Health Tips / Wellness
 * Actionable daily wellness cards paired with the tilted healthcare illustration.
 */
export function HealthTips({ onSelectTip }) {
  return (
    <section id="health-tips" className="section section--soft">
      <div className="container">
        <div className="section-header">
          <span className="eyebrow-badge">Health Tips</span>
          <h2 className="section-title">
            Live Healthy, <span className="text-accent">Live Better</span>
          </h2>
          <p className="section-subtitle">Simple tips for a healthier lifestyle.</p>
        </div>

        <div className="tips-layout">
          <div className="tips-list">
            {healthTipsList.map((tip) => (
              <button
                key={tip.id}
                type="button"
                className="tip-row-card"
                onClick={() => onSelectTip(tip.id)}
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
                  Read More
                  <ArrowRight size={15} aria-hidden="true" />
                </span>
              </button>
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
