import React, { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { Download, QrCode } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageProvider';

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
    qr,
    count,
    margin,
    size: count + margin * 2,
    pathData: parts.join(''),
  };
}

/**
 * Verification QR Image Pass card shown to end users on Delivery Order, Doctor Consultancy,
 * Lab Test, Physiotherapy, and Vaccination confirmation screens and on Admin's Pickup QR toggle.
 * Displays ONLY the scannable QR image + reference details + Save QR button (no clickable scan URLs).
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

  const handleDownloadQrImage = () => {
    if (typeof document === 'undefined') return;

    const triggerDownload = (blob, filename) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    };

    try {
      const scale = 10;
      const dim = matrix.size * scale;
      const canvas = document.createElement('canvas');
      canvas.width = dim;
      canvas.height = dim;
      const ctx = canvas.getContext('2d');
      if (ctx && typeof canvas.toBlob === 'function') {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, dim, dim);
        ctx.fillStyle = 'black';
        for (let r = 0; r < matrix.count; r += 1) {
          for (let c = 0; c < matrix.count; c += 1) {
            if (matrix.qr.isDark(r, c)) {
              ctx.fillRect((c + matrix.margin) * scale, (r + matrix.margin) * scale, scale, scale);
            }
          }
        }
        canvas.toBlob((blob) => {
          if (blob) {
            triggerDownload(blob, `Medicsys-QR-${refNumber || 'PASS'}.png`);
          }
        }, 'image/png');
        return;
      }
    } catch {
      // Fall back to SVG if canvas export is unavailable
    }

    const svgContent = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${matrix.size} ${matrix.size}" width="320" height="320"><rect width="${matrix.size}" height="${matrix.size}" fill="white"/><path d="${matrix.pathData}" fill="black"/></svg>`;
    triggerDownload(
      new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' }),
      `Medicsys-QR-${refNumber || 'PASS'}.svg`
    );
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
          </div>
        )}
        <p className="benefit-card__desc">{resolvedSubtitle}</p>
        <div className="hero-cta-group" style={{ marginTop: 'var(--space-xs)' }}>
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleDownloadQrImage}>
            <Download size={14} aria-hidden="true" />
            <span>{t('qr.save')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
