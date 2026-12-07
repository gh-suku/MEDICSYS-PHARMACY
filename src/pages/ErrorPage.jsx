import React from 'react';
import { AlertTriangle, Home, Mail, RefreshCw } from 'lucide-react';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';

/**
 * Custom Error Page (used by React ErrorBoundary and /error preview route)
 */
export function ErrorPage({
  code = '500',
  title = 'Unexpected System Error',
  message = 'Something interrupted loading this pharmacy view. You can refresh, return home, or contact our 24 x 7 support team.',
  onRetry,
}) {
  return (
    <section className="section page-hero-surface">
      <div className="container">
        <div className="card error-state-card">
          <div className="error-state-card__content">
            <span className="eyebrow-badge">
              <AlertTriangle size={15} aria-hidden="true" />
              System Notice &bull; {code}
            </span>

            <h1 className="page-title">
              {title.split(' ').slice(0, -1).join(' ')}{' '}
              <span className="text-accent">{title.split(' ').slice(-1)[0]}</span>
            </h1>

            <p className="section-subtitle">{message}</p>

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--accent"
                onClick={onRetry || (() => window.location.reload())}
              >
                <RefreshCw size={16} aria-hidden="true" />
                Try Again
              </button>

              <AppLink to="/" className="btn btn--primary">
                <Home size={16} aria-hidden="true" />
                Return Home
              </AppLink>

              <a href={`mailto:${companyInfo.supportEmail}`} className="btn btn--secondary">
                <Mail size={16} aria-hidden="true" />
                {companyInfo.supportEmail}
              </a>
            </div>
          </div>

          <div className="error-state-card__meta-box">
            <h2 className="benefit-card__title">24 x 7 Assistance</h2>
            <p className="benefit-card__desc">
              Support Desk: <strong>{companyInfo.supportEmail}</strong>
            </p>
            <p className="benefit-card__desc">
              Grievance Officer: <strong>{companyInfo.grievanceOfficer.name}</strong> (
              {companyInfo.grievanceOfficer.email})
            </p>
            <p className="benefit-card__desc">Location: {companyInfo.address}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
