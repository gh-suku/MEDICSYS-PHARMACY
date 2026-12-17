import React, { useState } from 'react';
import { ExternalLink, Layers, LocateFixed, MapPin, Minus, Plus } from 'lucide-react';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { trackEvent } from '../utils/analytics';

export const DEFAULT_MAP_ZOOM = 16;
export const MIN_MAP_ZOOM = 12;
export const MAX_MAP_ZOOM = 19;

/**
 * Build a Google Maps embed URL preserving the verified Medicsys Pharmacy pin
 * while updating viewport altitude (`!1d...`) for zoom +/- and map layer (`!5e0`/`!5e1`).
 */
export function buildGoogleMapsEmbedUrl({
  baseUrl = companyInfo.googleMapsEmbedUrl,
  zoom = DEFAULT_MAP_ZOOM,
  satellite = false,
} = {}) {
  const safeZoom = Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, Number(zoom) || DEFAULT_MAP_ZOOM));
  if (safeZoom === DEFAULT_MAP_ZOOM && !satellite) {
    return baseUrl;
  }

  let nextUrl = String(baseUrl || '');
  const zoomDelta = safeZoom - DEFAULT_MAP_ZOOM;
  if (zoomDelta !== 0) {
    nextUrl = nextUrl.replace(/(!1m3!1d)([\d.]+)/, (_, prefix, distStr) => {
      const baseDist = Number.parseFloat(distStr);
      if (!Number.isFinite(baseDist) || baseDist <= 0) {
        return `${prefix}${distStr}`;
      }
      const scaled = baseDist / Math.pow(2, zoomDelta);
      return `${prefix}${scaled.toFixed(4)}`;
    });
  }

  nextUrl = nextUrl.replace(/(!5e)[01]/, `$1${satellite ? '1' : '0'}`);
  return nextUrl;
}

/**
 * Reusable embedded Google Map with accessible + / - zoom, recenter, and
 * Roadmap/Satellite toggle controls. Used in both Footer (right column) and ContactPage.
 */
export function StoreMapEmbed({ variant = 'footer' }) {
  const { t } = useLanguage();
  const [zoom, setZoom] = useState(DEFAULT_MAP_ZOOM);
  const [satellite, setSatellite] = useState(false);
  const [recenterCount, setRecenterCount] = useState(0);

  const isFooter = variant === 'footer';
  const embedSrc = buildGoogleMapsEmbedUrl({ zoom, satellite });

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(MAX_MAP_ZOOM, prev + 1));
  };

  const handleZoomOut = () => {
    setZoom((prev) => Math.max(MIN_MAP_ZOOM, prev - 1));
  };

  const handleRecenter = () => {
    setZoom(DEFAULT_MAP_ZOOM);
    setSatellite(false);
    setRecenterCount((prev) => prev + 1);
  };

  const controlsOverlay = (
    <div className="store-map-controls" role="group" aria-label={t('map.controlsAria')}>
      <button
        type="button"
        className="store-map-ctrl-btn"
        aria-label={t('map.zoomIn')}
        title={t('map.zoomIn')}
        disabled={zoom >= MAX_MAP_ZOOM}
        onClick={handleZoomIn}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="store-map-ctrl-btn"
        aria-label={t('map.zoomOut')}
        title={t('map.zoomOut')}
        disabled={zoom <= MIN_MAP_ZOOM}
        onClick={handleZoomOut}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="store-map-ctrl-btn"
        aria-label={t('map.recenter')}
        title={t('map.recenter')}
        onClick={handleRecenter}
      >
        <LocateFixed size={13} aria-hidden="true" />
      </button>
    </div>
  );

  if (!isFooter) {
    return (
      <div className="contact-map-wrap">
        <div className="contact-map-toolbar">
          <span className="footer-map-card__label">
            <MapPin size={14} className="text-primary-brand" aria-hidden="true" />
            <span>{t('map.zoomLabel', { zoom })}</span>
          </span>
          <button
            type="button"
            className="store-map-layer-btn"
            aria-pressed={satellite}
            aria-label={satellite ? t('map.switchToRoad') : t('map.switchToSat')}
            onClick={() => setSatellite((prev) => !prev)}
          >
            <Layers size={13} aria-hidden="true" />
            <span>{satellite ? t('map.mapView') : t('map.satellite')}</span>
          </button>
        </div>
        <div className="contact-map-frame">
          <iframe
            key={`contact-${recenterCount}`}
            title="Medicsys Pharmacy Satanpur Google Maps Location"
            src={embedSrc}
            width="600"
            height="340"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
          {controlsOverlay}
        </div>
      </div>
    );
  }

  return (
    <div className="footer-map-card">
      <div className="footer-map-card__head">
        <span className="footer-map-card__label">
          <MapPin size={13} className="text-primary-brand" aria-hidden="true" />
          <span>{t('map.storeMap')}</span>
        </span>
        <div className="footer-map-card__head-actions">
          <button
            type="button"
            className="store-map-layer-btn"
            aria-pressed={satellite}
            aria-label={satellite ? t('map.switchToRoad') : t('map.switchToSat')}
            title={satellite ? t('map.switchToRoad') : t('map.switchToSat')}
            onClick={() => setSatellite((prev) => !prev)}
          >
            <Layers size={12} aria-hidden="true" />
            <span>{satellite ? t('map.mapView') : t('map.satShort')}</span>
          </button>
          <a
            href={companyInfo.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="footer-map-card__link"
            onClick={() => trackEvent('get_directions', { location: 'footer_map' })}
          >
            <span>{t('common.open')}</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="footer-map-card__frame">
        <iframe
          key={`footer-${recenterCount}`}
          title="Medicsys Pharmacy Google Maps Location"
          src={embedSrc}
          width="300"
          height="165"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
        {controlsOverlay}
      </div>
    </div>
  );
}
