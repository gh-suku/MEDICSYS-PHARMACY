import React from 'react';
import { FlaskConical, Home, Pill, Search, ShieldAlert, ShoppingBag, Stethoscope } from 'lucide-react';
import { assets } from '../assets/images';
import { AppLink } from '../router/RouterContext';

/**
 * Custom 404 Page (rendered for any unknown route)
 */
export function NotFoundPage({ onOpenSearch }) {
  return (
    <section className="section page-hero-surface">
      <div className="container">
        <div className="card error-state-card">
          <div className="error-state-card__content">
            <span className="eyebrow-badge">
              <ShieldAlert size={15} aria-hidden="true" />
              Error 404
            </span>

            <h1 className="page-title">
              Page <span className="text-accent">Not Found</span>
            </h1>

            <p className="section-subtitle">
              The pharmacy page or URL you visited could not be found. Browse our pharmacy
              catalog, upload a prescription, or book doctor and lab services below.
            </p>

            <div className="hero-cta-group">
              <AppLink to="/" className="btn btn--accent">
                <Home size={16} aria-hidden="true" />
                Back to Homepage
              </AppLink>

              <AppLink to="/products" className="btn btn--primary">
                <ShoppingBag size={16} aria-hidden="true" />
                Browse All Medicines
              </AppLink>

              {onOpenSearch && (
                <button type="button" className="btn btn--secondary" onClick={onOpenSearch}>
                  <Search size={16} aria-hidden="true" />
                  Search Storefront
                </button>
              )}
            </div>

            <div className="policy-pills" role="navigation" aria-label="Main Pharmacy Sections">
              <AppLink to="/prescription-medicines" className="policy-pill-link">
                <Pill size={14} aria-hidden="true" />
                Upload Prescription (Rx)
              </AppLink>
              <AppLink to="/doctor-consultancy" className="policy-pill-link">
                <Stethoscope size={14} aria-hidden="true" />
                Doctor Consultancy
              </AppLink>
              <AppLink to="/lab-tests" className="policy-pill-link">
                <FlaskConical size={14} aria-hidden="true" />
                Lab Tests
              </AppLink>
              <AppLink to="/otc-health-products" className="policy-pill-link">
                OTC Health Guidelines
              </AppLink>
              <AppLink to="/wellness-nutrition" className="policy-pill-link">
                Wellness &amp; Nutrition
              </AppLink>
              <AppLink to="/baby-care-products" className="policy-pill-link">
                Baby Care
              </AppLink>
            </div>
          </div>

          <div className="error-state-card__visual">
            <img
              src={assets.faqIllustration}
              alt="Medicsys Pharmacy healthcare guide illustration"
              className="error-state-card__img"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
