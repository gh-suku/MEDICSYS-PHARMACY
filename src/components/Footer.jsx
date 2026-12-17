import React from 'react';
import { Clock, Globe, Mail, MapPin, Phone, UserCheck } from 'lucide-react';
import { companyInfo, footerColumns } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { trackEvent } from '../utils/analytics';
import { BrandLogo } from './BrandLogo';
import { StoreMapEmbed } from './StoreMapEmbed';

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

const FOOTER_COL_KEY_BY_TITLE = {
  'Shop & Bookings': 'footer.col.shopBookings',
  'Company & Help': 'footer.col.companyHelp',
  'Policies & Consent': 'footer.col.policiesConsent',
  'Crawl & Trust Files': 'footer.col.crawlFiles',
};

const FOOTER_LINK_KEY_BY_HREF = {
  '/products': 'footer.link.medicinesCategories',
  '/prescription-medicines': 'nav.uploadRx',
  '/doctor-consultancy': 'nav.doctorConsultancy',
  '/lab-tests': 'nav.labTests',
  '/physiotherapy': 'nav.physiotherapy',
  '/vaccination': 'nav.vaccination',
  '/otc-health-products': 'footer.link.otcGuidelines',
  '/wellness-nutrition': 'service.wellness-nutrition.title',
  '/baby-care-products': 'footer.link.babyCareGuidelines',
  '/personal-care': 'footer.link.personalCareHygiene',
  '/health-devices': 'footer.link.homeDevices',
  '/login': 'header.login',
  '/signup': 'header.signup',
  '/account': 'footer.link.profileSettings',
  '/about': 'footer.link.aboutMedicsys',
  '/contact': 'footer.link.contactDirections',
  '/satanpur-delivery': 'nav.satanpurDelivery',
  '/editorial-policy': 'footer.link.editorialPolicy',
  '/#services': 'footer.link.ourServices',
  '/health-tips': 'footer.link.healthTipsGuides',
  '/#faq': 'footer.link.faqs',
  '/error': 'footer.link.errorPage',
  '/privacy-policy': 'cookie.privacyPolicy',
  '/terms-and-conditions': 'footer.link.terms',
  '/cookie-policy': 'cookie.cookiePolicy',
  '#cookie-consent': 'footer.link.cookieSettings',
  '/refund-policy': 'footer.link.refundPolicy',
  '/shipping-policy': 'footer.link.shippingPolicy',
};

/**
 * Section 8 — Light White-to-Green Gradient Footer
 */
export function Footer({ onOpenCookiePrefs }) {
  const { t } = useLanguage();

  const translateColTitle = (title) =>
    FOOTER_COL_KEY_BY_TITLE[title] ? t(FOOTER_COL_KEY_BY_TITLE[title]) : title;

  const translateLinkLabel = (link) => {
    const key = FOOTER_LINK_KEY_BY_HREF[link.href];
    return key ? t(key) : link.label;
  };

  const rightColumn = footerColumns[footerColumns.length - 1];
  const primaryColumns = footerColumns.slice(0, -1);

  const renderFooterLink = (link) => {
    const label = translateLinkLabel(link);
    return link.action === 'cookie-consent' ? (
      <button
        type="button"
        className="footer-col__link footer-col__btn"
        onClick={onOpenCookiePrefs}
      >
        {label}
      </button>
    ) : link.external ? (
      <a
        href={link.href}
        className="footer-col__link"
        target="_blank"
        rel="noopener noreferrer"
      >
        {label}
      </a>
    ) : (
      <AppLink
        to={link.href}
        className="footer-col__link"
        rel={link.rel || undefined}
      >
        {label}
      </AppLink>
    );
  };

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
            <p className="footer-tagline">{t('footer.tagline')}</p>
            <p className="footer-desc">{t('footer.desc')}</p>

            <ul className="footer-meta-list" aria-label={t('footer.metaAria')}>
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
                  {t('footer.storeLabel')} {t('common.openingHours')} &bull; {t('footer.supportLabel')}{' '}
                  {companyInfo.supportHours}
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
                  {t('footer.grievanceOfficer')} <strong>{companyInfo.grievanceOfficer.name}</strong> (
                  <a href={`mailto:${companyInfo.grievanceOfficer.email}`}>
                    {companyInfo.grievanceOfficer.email}
                  </a>
                  )
                </span>
              </li>
              <li className="footer-meta-item">
                <span>
                  {!/^\[.*\]$/.test(String(companyInfo.regulatory.drugLicenceNumber || '').trim()) && (
                    <>
                      {t('footer.licenceLabel')} {companyInfo.regulatory.drugLicenceNumber} &bull;{' '}
                    </>
                  )}
                  {t('footer.pharmacistLabel')} <strong>{companyInfo.regulatory.pharmacistNameAndReg}</strong>
                </span>
              </li>
            </ul>
          </div>

          {primaryColumns.map((col) => (
            <div key={col.title}>
              <h2 className="footer-col__title">{translateColTitle(col.title)}</h2>
              <ul className="footer-col__list">
                {col.links.map((link) => (
                  <li key={link.label}>{renderFooterLink(link)}</li>
                ))}
              </ul>
            </div>
          ))}

          {rightColumn && (
            <div className="footer-col--right">
              <div className="footer-col__links-block">
                <h2 className="footer-col__title">{translateColTitle(rightColumn.title)}</h2>
                <ul className="footer-col__list">
                  {rightColumn.links.map((link) => (
                    <li key={link.label}>{renderFooterLink(link)}</li>
                  ))}
                </ul>
              </div>

              <StoreMapEmbed variant="footer" />
            </div>
          )}
        </div>

        <div className="footer-bottom">
          <p className="footer-bottom__copy">
            {t('footer.copyright', { brand: companyInfo.brandName })} &bull; {companyInfo.address}{' '}
            &bull; {companyInfo.supportHours} &bull;{' '}
            <a
              href={companyInfo.developer.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-dev-link"
            >
              {t('footer.developedBy')}
            </a>
          </p>

          <div className="footer-socials" aria-label={t('footer.socialAria')}>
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
