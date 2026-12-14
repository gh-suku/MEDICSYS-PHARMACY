import React from 'react';
import { ArrowRight, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import { assets } from '../assets/images';
import { heroHighlights } from '../data/siteData';
import { IconGlyph } from './IconGlyph';

/**
 * Section 1 — Hero Banner
 * Primary landing section featuring headline, brand taglines, CTA buttons,
 * key service highlights, and the central doctor healthcare visual.
 */
export function Hero() {
  return (
    <section id="home" className="hero-section">
      <div className="deco-blob hero-blob-right" aria-hidden="true" />
      <div className="deco-blob hero-blob-bottom" aria-hidden="true" />
      <Plus className="deco-plus" size={34} style={{ top: '14%', left: '46%' }} aria-hidden="true" />
      <Plus className="deco-plus" size={26} style={{ bottom: '18%', right: '8%' }} aria-hidden="true" />

      <div className="container">
        <div className="hero-grid">
          <div className="hero-content">
            <div className="hero-copy">
              <span className="eyebrow-badge">
                <ShieldCheck size={15} aria-hidden="true" />
                Your Health, Our Priority
              </span>

              <h1 className="hero-title">
                Medicsys <span className="text-accent">Pharmacy</span>
              </h1>

              <p className="hero-supporting">Healthy Life, Happier You.</p>

              <p className="hero-description">
                Community Pharmacy in Satanpur &amp; Medical Store in Samastipur &bull; Quality
                Medicines &bull; Doctor &amp; Lab Care
              </p>
            </div>

            <div className="hero-cta-group">
              <a href="#products" className="btn btn--accent">
                Shop Medicines
                <ArrowRight size={17} aria-hidden="true" />
              </a>

              <a href="#health-tips" className="btn btn--secondary">
                Explore Health Tips
              </a>
            </div>

            <ul className="hero-highlights" aria-label="Pharmacy highlights">
              {heroHighlights.map((item) => (
                <li key={item.id} className="hero-highlight-item">
                  <span className="hero-highlight-icon">
                    <IconGlyph name={item.icon} size={16} />
                  </span>
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="hero-visual">
            <div className="hero-visual__backdrop hero-visual__backdrop--doctor">
              <div className="hero-shield-badge" aria-hidden="true">
                <svg viewBox="0 0 56 64" fill="none" className="hero-shield-badge__svg">
                  <path
                    d="M28 4L50 13V30C50 45 40 55 28 60C16 55 6 45 6 30V13L28 4Z"
                    fill="var(--color-primary)"
                    stroke="var(--color-white)"
                    strokeWidth="4"
                  />
                  <path
                    d="M24.5 21H31.5V28H38.5V35H31.5V42H24.5V35H17.5V28H24.5V21Z"
                    fill="var(--color-white)"
                  />
                </svg>
              </div>

              <picture>
                <source
                  srcSet="/images/doctor-560.avif 560w, /images/doctor.avif 1124w"
                  sizes="(max-width: 640px) 130px, 480px"
                  type="image/avif"
                />
                <source
                  srcSet="/images/doctor-560.webp 560w, /images/doctor.webp 1124w"
                  sizes="(max-width: 640px) 130px, 480px"
                  type="image/webp"
                />
                <img
                  src={assets.heroDoctor}
                  width={1124}
                  height={1399}
                  alt="Smiling female doctor with white coat and stethoscope representing Medicsys Pharmacy care"
                  className="hero-visual__img hero-visual__img--doctor"
                  fetchPriority="high"
                  decoding="sync"
                />
              </picture>

              <div className="hero-float-card">
                <span className="hero-float-card__dot" aria-hidden="true" />
                <span>Trusted Healthcare Guidance</span>
                <Sparkles size={15} className="text-primary-brand" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
