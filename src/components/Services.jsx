import React from 'react';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { assets } from '../assets/images';
import { pharmacyServices } from '../data/siteData';
import { IconGlyph } from './IconGlyph';

/**
 * Section 3 — Pharmacy Services
 * Six core healthcare service cards paired with the family wellness image panel.
 */
export function Services() {
  return (
    <section id="services" className="section section--soft">
      <div className="container">
        <div className="section-header">
          <span className="eyebrow-badge">Our Services</span>
          <h2 className="section-title">
            More Than <span className="text-accent">Just a Pharmacy</span>
          </h2>
          <p className="section-subtitle">Your Complete Healthcare Partner.</p>
        </div>

        <div className="services-layout">
          <div className="services-grid">
            {pharmacyServices.map((service) => (
              <article key={service.id} className="card service-card">
                <div className="card-top-row">
                  <div className="icon-circle">
                    <IconGlyph name={service.icon} size={22} />
                  </div>
                  <span className="card-pill-tag">{service.tag}</span>
                </div>
                <h3 className="service-card__title">{service.title}</h3>
                <p className="service-card__desc">{service.description}</p>
                <a href="#products" className="service-card__link">
                  <span>Explore service</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>

          <div className="services-family-panel">
            <div className="services-family-panel__frame">
              <img
                src={assets.family}
                alt="Happy Indian family smiling together representing family health and wellness"
                className="services-family-panel__img"
              />
            </div>
            <div className="trust-pill-badge">
              <ShieldCheck size={18} className="text-primary-brand" aria-hidden="true" />
              <span>Trusted by Millions for a Healthier Tomorrow.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
