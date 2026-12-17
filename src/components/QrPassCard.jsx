import React, { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { Download, ExternalLink, QrCode } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

/**
 * Generates an accurate SVG QR path using theme CSS tokens (zero hardcoded hex colors).
 */
function buildQrMatrix(text) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text || 'https://medicsyspharmacy.in/scan-qr'));
  qr.make();
  const count = qr.getModuleCount();
  const margin = 2;
  const parts = [];
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (qr.isDark(r, c)) {
        parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return {
    size: count + margin * 2,
    pathData: parts.join(''),
  };
}

/**
 * Reusable Verification QR Pass card shown on Delivery Order, Doctor Consultancy,
 * Lab Test confirmation screens and inside the Scan QR Verification workflow.
 */
export function QrPassCard({
  kind = 'order',
  refNumber = '',
  customerName = '',
  qrToken = '',
  qrVerifyUrl = '',
  stage = '',
  title,
  subtitle,
  showScanLink = false,
}) {
  const { t } = useLanguage();
  const resolvedTitle = title || t('qr.defaultTitle');
  const resolvedSubtitle = subtitle || t('qr.defaultSubtitle');

  const scanPath = useMemo(() => {
    const params = new URLSearchParams();
    if (kind) params.set('type', kind);
    if (refNumber) params.set('id', refNumber);
    if (customerName) params.set('name', customerName);
    if (qrToken) params.set('token', qrToken);
    if (stage === 'dispatch') params.set('stage', 'dispatch');
    return `/scan-qr?${params.toString()}`;
  }, [kind, refNumber, customerName, qrToken, stage]);

  const payloadValue = useMemo(() => {
    if (qrVerifyUrl) return qrVerifyUrl;
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}${scanPath}`;
    }
    return `https://medicsyspharmacy.in${scanPath}`;
  }, [qrVerifyUrl, scanPath]);

  const matrix = useMemo(() => buildQrMatrix(payloadValue), [payloadValue]);

  const handleDownloadSvg = () => {
    if (typeof document === 'undefined') return;
    const svgContent = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${matrix.size} ${matrix.size}" width="320" height="320"><rect width="${matrix.size}" height="${matrix.size}" fill="white"/><path d="${matrix.pathData}" fill="black"/></svg>`;
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Medicsys-QR-${refNumber || 'PASS'}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="qr-pass-card">
      <div className="qr-pass-card__visual">
        <svg
          className="qr-pass-svg"
          viewBox={`0 0 ${matrix.size} ${matrix.size}`}
          role="img"
          aria-label={`Verification QR code for ${refNumber}`}
        >
          <rect
            x="0"
            y="0"
            width={matrix.size}
            height={matrix.size}
            className="qr-pass-svg__bg"
          />
          <path d={matrix.pathData} className="qr-pass-svg__fg" />
        </svg>
      </div>

      <div className="qr-pass-card__body">
        <span className="eyebrow-badge">
          <QrCode size={14} aria-hidden="true" />
          {resolvedTitle}
        </span>
        <div className="tip-row-card__title">
          {t('qr.id')} <code>{refNumber}</code>
        </div>
        {customerName && (
          <div className="tip-row-card__desc">
            {t('qr.name')} <strong>{customerName}</strong>
            {qrToken ? (
              <>
                {' '}
                &bull; {t('qr.code')} <code>{qrToken}</code>
              </>
            ) : null}
          </div>
        )}
        <p className="benefit-card__desc">{resolvedSubtitle}</p>
        <div className="hero-cta-group" style={{ marginTop: 'var(--space-xs)' }}>
          {showScanLink && (
            <AppLink to={scanPath} className="btn btn--accent btn--sm">
              <ExternalLink size={14} aria-hidden="true" />
              <span>{t('qr.openScan')}</span>
            </AppLink>
          )}
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleDownloadSvg}>
            <Download size={14} aria-hidden="true" />
            <span>{t('qr.save')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
