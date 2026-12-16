import React from 'react';
import { Clock, ExternalLink, Globe, Mail, MapPin, Phone, UserCheck } from 'lucide-react';
import { companyInfo, footerColumns } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { trackEvent } from '../utils/analytics';
import { BrandLogo } from './BrandLogo';

const SOCIAL_LINKS = [
  {
    name: 'Facebook',
    path: 'M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z',
  },
  {
    name: 'YouTube',
    path: 'M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z',
    extra: 'M9.75 15.02 15.5 11.75 9.75 8.48v6.54z',
  },
  {
    name: 'Instagram',
    link: 'https://www.instagram.com/medicsys7254063005/',
    rect: true,
    extra: 'M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z',
    dot: true,
  },
  {
    name: 'LinkedIn',
    path: 'M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z M2 9h4v12H2z',
    circle: true,
  },
];

/**
 * Section 8 — Light White-to-Green Gradient Footer
 * Links all policies, cookie consent preferences, auth/account routes, crawl files,
 * 24 x 7 support email, Satanpur Ward Number 01 location, Pharmacist, Grievance Officer,
 * and Developer info.
 */
export function Footer({ onOpenCookiePrefs }) {
  return (
    <footer className="site-footer">
      <div className="footer-wave-bg" aria-hidden="true">
        <svg viewBox="0 0 1440 160" preserveAspectRatio="none" className="footer-wave-svg">
          <path
            d="M0,96 C260,150 520,30 820,86 C1080,134 1280,52 1440,84 L1440,160 L0,160 Z"
            fill="var(--color-footer-wave)"
          />
          <path
            d="M0,124 C340,68 680,152 1040,104 C1220,80 1350,108 1440,120 L1440,160 L0,160 Z"
            fill="var(--color-footer-wave)"
          />
        </svg>
      </div>

      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <BrandLogo variant="light" />
            <p className="footer-tagline">{companyInfo.tagline}</p>
            <p className="footer-desc">
              Quality medicines, trusted guidance, and everyday wellness essentials for
              families across India.
            </p>

            <ul className="footer-meta-list" aria-label="Address, Phone, Hours, and Grievance Officer">
              <li className="footer-meta-item">
                <MapPin size={15} className="text-primary-brand" aria-hidden="true" />
                <span>{companyInfo.address}</span>
              </li>
              <li className="footer-meta-item">
                <Phone size={15} className="text-primary-brand" aria-hidden="true" />
                <span>
                  <a
                    href={companyInfo.telHref}
                    onClick={() => trackEvent('click_call', { location: 'footer' })}
                  >
                    {companyInfo.phone}
                  </a>{' '}
                  &bull;{' '}
                  <a
                    href={companyInfo.whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('click_whatsapp', { location: 'footer' })}
                  >
                    WhatsApp
                  </a>
                </span>
              </li>
              <li className="footer-meta-item">
                <Clock size={15} className="text-primary-brand" aria-hidden="true" />
                <span>
                  Store: {companyInfo.openingHours} &bull; Support: {companyInfo.supportHours}
                </span>
              </li>
              <li className="footer-meta-item">
                <Mail size={15} className="text-primary-brand" aria-hidden="true" />
                <a href={`mailto:${companyInfo.supportEmail}`}>
                  {companyInfo.supportEmail}
                </a>
              </li>
              <li className="footer-meta-item">
                <UserCheck size={15} className="text-primary-brand" aria-hidden="true" />
                <span>
                  Grievance Officer: <strong>{companyInfo.grievanceOfficer.name}</strong> (
                  <a href={`mailto:${companyInfo.grievanceOfficer.email}`}>
                    {companyInfo.grievanceOfficer.email}
                  </a>
                  )
                </span>
              </li>
              <li className="footer-meta-item">
                <span>
                  {!/^\[.*\]$/.test(String(companyInfo.regulatory.drugLicenceNumber || '').trim()) && (
                    <>Licence: {companyInfo.regulatory.drugLicenceNumber} &bull; </>
                  )}
                  Pharmacist: <strong>{companyInfo.regulatory.pharmacistNameAndReg}</strong>
                </span>
              </li>
            </ul>

            <div className="footer-map-card">
              <div className="footer-map-card__head">
                <span className="footer-map-card__label">
                  <MapPin size={13} className="text-primary-brand" aria-hidden="true" />
                  <span>Store Map &bull; Satanpur</span>
                </span>
                <a
                  href={companyInfo.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-map-card__link"
                  onClick={() => trackEvent('get_directions', { location: 'footer_map' })}
                >
                  <span>Directions</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </div>
              <div className="footer-map-card__frame">
                <iframe
                  title="Medicsys Pharmacy Google Maps Location"
                  src={companyInfo.googleMapsEmbedUrl}
                  width="300"
                  height="150"
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>
            </div>
          </div>

          {footerColumns.map((col) => (
            <div key={col.title}>
              <h2 className="footer-col__title">{col.title}</h2>
              <ul className="footer-col__list">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {link.action === 'cookie-consent' ? (
                      <button
                        type="button"
                        className="footer-col__link footer-col__btn"
                        onClick={onOpenCookiePrefs}
                      >
                        {link.label}
                      </button>
                    ) : link.external ? (
                      <a
                        href={link.href}
                        className="footer-col__link"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <AppLink
                        to={link.href}
                        className="footer-col__link"
                        rel={link.rel || undefined}
                      >
                        {link.label}
                      </AppLink>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="footer-bottom">
          <p className="footer-bottom__copy">
            Copyright &copy; 2026 {companyInfo.brandName}. &bull; {companyInfo.address} &bull;{' '}
            {companyInfo.supportHours} &bull;{' '}
            <a
              href={companyInfo.developer.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-dev-link"
            >
              Developed by Sudhanshu
            </a>
          </p>

          <div className="footer-socials" aria-label="Social media channels">
            {SOCIAL_LINKS.map((social) => {
              const handleKey = social.name.toLowerCase();
              const siteProfileUrl = String(companyInfo.socialProfiles?.[handleKey] || '').trim();
              const configuredUrl = /^https?:\/\//i.test(siteProfileUrl)
                ? siteProfileUrl
                : String(social.link || '').trim();
              const isLiveExternal = /^https?:\/\//i.test(configuredUrl);
              if (!isLiveExternal) {
                return null;
              }
              const svgIcon = (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {social.rect && <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />}
                  {social.path && <path d={social.path} />}
                  {social.extra && <path d={social.extra} />}
                  {social.dot && <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />}
                  {social.circle && <circle cx="4" cy="4" r="2" />}
                </svg>
              );

              return (
                <a
                  key={social.name}
                  href={configuredUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-social-btn"
                  aria-label={`${companyInfo.brandName} on ${social.name}`}
                >
                  {svgIcon}
                </a>
              );
            })}
          </div>

          <AppLink to="/" className="footer-domain">
            <Globe size={16} aria-hidden="true" />
            <span>{companyInfo.domain}</span>
          </AppLink>
        </div>
      </div>
    </footer>
  );
}
