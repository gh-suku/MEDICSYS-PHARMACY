import React from 'react';
import { assets } from '../assets/images';
import { AppLink } from '../router/RouterContext';

/**
 * Reusable Medicsys Pharmacy Logo
 *
 * Uses CSS theme tokens (--color-primary, --color-accent) for the default
 * vector emblem so theme updates reflect in the logo immediately. If assets.logo
 * is updated to a custom raster image in src/assets/images.js, renders that image.
 */
export function BrandLogo({ variant = 'light', size = 'md' }) {
  const isCustomRaster =
    assets.logo && assets.logo !== '/images/medicsys-logo.svg';

  const isDarkSurface = variant === 'dark';

  return (
    <AppLink to="/" className={`brand-logo brand-logo--${size}`} aria-label="Medicsys Pharmacy Home">
      {isCustomRaster ? (
        <img src={assets.logo} alt="Medicsys Pharmacy" className="brand-logo__img" />
      ) : (
        <span className="brand-logo__mark" aria-hidden="true">
          <svg viewBox="0 0 44 44" fill="none" className="brand-logo__svg">
            <path
              d="M17 4H27V17H40V27H27V40H17V27H4V17H17V4Z"
              fill={isDarkSurface ? 'var(--color-white)' : 'var(--color-primary)'}
            />
            <path
              d="M15.5 27.5C15.5 20 21 14.5 28.5 14.5C28.5 22 23 27.5 15.5 27.5Z"
              fill={isDarkSurface ? 'var(--color-primary)' : 'var(--color-white)'}
            />
            <path
              d="M16 27C19.5 23.5 23.5 19.5 27 16"
              stroke={isDarkSurface ? 'var(--color-white)' : 'var(--color-primary)'}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="34.5" cy="9.5" r="4.2" fill="var(--color-accent)" />
          </svg>
        </span>
      )}
      <span className="brand-logo__text">
        <span className={isDarkSurface ? 'brand-logo__primary--on-dark' : 'brand-logo__primary'}>
          Medicsys
        </span>
        <span className={isDarkSurface ? 'brand-logo__secondary--on-dark' : 'brand-logo__secondary'}>
          Pharmacy
        </span>
      </span>
    </AppLink>
  );
}
