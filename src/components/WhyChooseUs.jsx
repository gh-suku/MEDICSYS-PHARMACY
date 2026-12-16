import React from 'react';
import { ArrowRight, MessageCircle } from 'lucide-react';
import { assets } from '../assets/images';
import { whyChooseBenefits } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { IconGlyph } from './IconGlyph';

/**
 * Section 2 — Why Choose Medicsys Pharmacy?
 * Four detailed benefit cards followed by the light-green customer support
 * banner showcasing the medicine bottle & capsules visual.
 */
export function WhyChooseUs() {
  return (
    <section id="why-choose-us" className="section">
      <div className="container">
        <div className="section-header section-header--center">
          <span className="eyebrow-badge">Why Choose Us</span>
          <h2 className="section-title">
            Care You Can <span className="text-accent">Count On</span>
          </h2>
          <p className="section-subtitle">Because your health deserves the best.</p>
        </div>

        <div className="benefits-grid">
          {whyChooseBenefits.map((benefit) => (
            <article key={benefit.id} className="card benefit-card">
              <div className="card-top-row">
                <div className="icon-circle">
                  <IconGlyph name={benefit.icon} size={24} />
                </div>
                <span className="card-pill-tag">{benefit.tag}</span>
              </div>
              <h3 className="benefit-card__title">{benefit.title}</h3>
              <p className="benefit-card__desc">{benefit.description}</p>
            </article>
          ))}
        </div>

        <div id="support-banner" className="support-banner">
          <div className="support-banner__content">
            <span className="eyebrow-badge">
              <MessageCircle size={15} aria-hidden="true" />
              Customer Care Desk
            </span>
            <h3 className="support-banner__title">
              Need Help? Our support team is here for you.
            </h3>
            <p className="support-banner__text">
              Have a question about medicines, wellness categories, or pharmacy care? Reach
              out to our dedicated healthcare support team for friendly guidance.
            </p>
            <div className="support-banner__actions">
              <AppLink to="/contact" className="btn btn--accent">
                Contact Us
                <ArrowRight size={17} aria-hidden="true" />
              </AppLink>
              <a href="#faq" className="btn btn--secondary">
                View FAQs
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
                  alt="Medicine bottle spilling red and white healthcare capsules with fresh green leaves"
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
