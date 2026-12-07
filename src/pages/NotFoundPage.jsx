import React from 'react';
import { ArrowLeft, Home, Search, ShieldAlert } from 'lucide-react';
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
              The pharmacy page or URL you visited could not be found. Use the quick links
              below to return to Medicsys Pharmacy or search our categories.
            </p>

            <div className="hero-cta-group">
              <AppLink to="/" className="btn btn--accent">
                <Home size={16} aria-hidden="true" />
                Back to Homepage
              </AppLink>

              {onOpenSearch && (
                <button type="button" className="btn btn--secondary" onClick={onOpenSearch}>
                  <Search size={16} aria-hidden="true" />
                  Search Storefront
                </button>
              )}

              <AppLink to="/login" className="btn btn--primary">
                <ArrowLeft size={16} aria-hidden="true" />
                Go to Login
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
