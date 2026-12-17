import React from 'react';
import { Clock, ExternalLink, Mail, MapPin, MessageCircle, Phone, UserCheck } from 'lucide-react';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { trackEvent } from '../utils/analytics';

function isUnsetPlaceholder(value) {
  return !value || /^\[.*\]$/.test(String(value).trim());
}

/**
 * Single consistent NAP (Name, Address, Phone) block consumed across
 * ContactPage, AboutPage, and Footer so local details match schema 1:1.
 */
export function LocalNapBlock({ showRegulatory = false, compact = false, hidePlaceholders = false }) {
  const { t } = useLanguage();
  const regulatoryItems = [];
  if (!hidePlaceholders || !isUnsetPlaceholder(companyInfo.regulatory.drugLicenceNumber)) {
    regulatoryItems.push({
      label: t('nap.drugLicence'),
      value: companyInfo.regulatory.drugLicenceNumber,
    });
  }
  if (!hidePlaceholders || !isUnsetPlaceholder(companyInfo.regulatory.gstin)) {
    regulatoryItems.push({
      label: t('nap.gstin'),
      value: companyInfo.regulatory.gstin,
    });
  }
  regulatoryItems.push({
    label: t('nap.pharmacistInCharge'),
    value: companyInfo.regulatory.pharmacistNameAndReg,
  });

  return (
    <div className={compact ? 'nap-block nap-block--compact' : 'nap-block'}>
      <ul className="footer-meta-list" aria-label="Medicsys Pharmacy Business Details">
        <li className="footer-meta-item">
          <MapPin size={15} className="text-primary-brand" aria-hidden="true" />
          <span>
            <strong>{companyInfo.brandName}</strong> &mdash; {companyInfo.address}
          </span>
        </li>
        <li className="footer-meta-item">
          <Phone size={15} className="text-primary-brand" aria-hidden="true" />
          <span>
            {t('nap.phone')}{' '}
            <a
              href={companyInfo.telHref}
              className="nap-link"
              onClick={() => trackEvent('click_call', { location: 'nap_block' })}
            >
              {companyInfo.phone}
            </a>
          </span>
        </li>
        <li className="footer-meta-item">
          <MessageCircle size={15} className="text-primary-brand" aria-hidden="true" />
          <span>
            {t('nap.whatsapp')}{' '}
            <a
              href={companyInfo.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="nap-link"
              onClick={() => trackEvent('click_whatsapp', { location: 'nap_block' })}
            >
              {companyInfo.whatsappNumber}
            </a>
          </span>
        </li>
        <li className="footer-meta-item">
          <Clock size={15} className="text-primary-brand" aria-hidden="true" />
          <span>
            {t('nap.storeHours')} <strong>{t('common.openingHours')}</strong> ({t('nap.digitalDesk')}{' '}
            {companyInfo.supportHours})
          </span>
        </li>
        <li className="footer-meta-item">
          <Mail size={15} className="text-primary-brand" aria-hidden="true" />
          <span>
            {t('nap.email')}{' '}
            <a href={`mailto:${companyInfo.supportEmail}`} className="nap-link">
              {companyInfo.supportEmail}
            </a>
          </span>
        </li>
        <li className="footer-meta-item">
          <UserCheck size={15} className="text-primary-brand" aria-hidden="true" />
          <span>
            {t('footer.grievanceOfficer')} <strong>{companyInfo.grievanceOfficer.name}</strong> (
            <a href={`mailto:${companyInfo.grievanceOfficer.email}`} className="nap-link">
              {companyInfo.grievanceOfficer.email}
            </a>
            )
          </span>
        </li>
      </ul>

      {!compact && (
        <div className="nap-actions">
          <a
            href={companyInfo.telHref}
            className="btn btn--primary btn--sm"
            onClick={() => trackEvent('click_call', { location: 'nap_cta' })}
          >
            <Phone size={15} aria-hidden="true" />
            <span>{t('nap.call', { phone: companyInfo.phone })}</span>
          </a>
          <a
            href={companyInfo.whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn--secondary btn--sm"
            onClick={() => trackEvent('click_whatsapp', { location: 'nap_cta' })}
          >
            <MessageCircle size={15} aria-hidden="true" />
            <span>{t('nap.whatsappCta')}</span>
          </a>
          <a
            href={companyInfo.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn--secondary btn--sm"
            onClick={() => trackEvent('get_directions', { location: 'nap_cta' })}
          >
            <ExternalLink size={15} aria-hidden="true" />
            <span>{t('nap.directions')}</span>
          </a>
        </div>
      )}

      {showRegulatory && (
        <div className="nap-regulatory-box">
          <p className="benefit-card__desc">
            {/* TODO(owner): Update regulatory placeholders in src/data/siteData.js */}
            {regulatoryItems.map((item, idx) => (
              <React.Fragment key={item.label}>
                {idx > 0 && ' \u2022 '}
                <strong>{item.label}:</strong> {item.value}
              </React.Fragment>
            ))}
          </p>
        </div>
      )}
    </div>
  );
}
