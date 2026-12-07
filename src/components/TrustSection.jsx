import React from 'react';
import { ArrowRight } from 'lucide-react';
import { trustPillars } from '../data/siteData';
import { IconGlyph } from './IconGlyph';

/**
 * Section 6 — Trust and Brand Benefits
 * Wide rounded trust card with 5 horizontal pharmacy commitments and
 * theme-reactive heart pulse & leaf accent.
 */
export function TrustSection() {
  return (
    <section id="trust" className="section trust-section">
      <div className="container">
        <div className="trust-card">
          <div className="trust-card__wave" aria-hidden="true">
            <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="footer-wave-svg">
              <path
                d="M0,76 C240,120 480,26 760,72 C960,104 1100,48 1200,68 L1200,120 L0,120 Z"
                fill="var(--color-footer-wave)"
              />
            </svg>
          </div>
          <div className="trust-card__top">
            <div className="section-header">
              <span className="eyebrow-badge">Why Choose Medicsys Pharmacy?</span>
              <h2 className="section-title">
                Your Trusted Partner in <span className="text-accent">Better Health</span>
              </h2>
              <p className="section-subtitle">
                Because you deserve the best care, always.
              </p>
            </div>

            <div className="trust-card__cta-wrap">
              <svg
                viewBox="0 0 90 76"
                fill="none"
                className="trust-heart-motif"
                aria-hidden="true"
              >
                <path
                  d="M45 66C45 66 11 45 11 23C11 12.5 19 5 29 5C35.8 5 41.5 8.8 45 14C48.5 8.8 54.2 5 61 5C71 5 79 12.5 79 23C79 45 45 66 45 66Z"
                  stroke="var(--color-accent)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M17 36H30L35 24L41 47L48 18L54 39L59 34H73"
                  stroke="var(--color-accent)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M58 64C58 54 66 47 76 48C78 57 72 66 63 66C60 66 58 65 58 64Z"
                  fill="var(--color-primary)"
                />
              </svg>

              <a href="#products" className="btn btn--primary">
                Shop with Confidence
                <ArrowRight size={17} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="trust-strip" role="list" aria-label="Medicsys trust benefits">
            {trustPillars.map((pillar) => (
              <div
                key={pillar.id}
                className="trust-strip__item"
                role="listitem"
                aria-label={pillar.label}
                title={pillar.label}
              >
                <span className="icon-circle">
                  <IconGlyph name={pillar.icon} size={22} />
                </span>
                <span className="trust-strip__label trust-strip__label--full">
                  {pillar.label}
                </span>
                <span className="trust-strip__label trust-strip__label--compact" aria-hidden="true">
                  {pillar.shortLabel}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
