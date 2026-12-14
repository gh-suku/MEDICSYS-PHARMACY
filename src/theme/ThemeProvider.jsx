/**
 * ThemeProvider & CSS Custom Property Generator
 *
 * Reads the central theme configuration (src/theme/theme.js) and applies
 * all CSS custom properties onto :root, deriving tonal shades, gradients,
 * shadows, and interactive alpha tokens directly from the base theme palette.
 */
import { useEffect, useLayoutEffect } from 'react';
import { theme as defaultTheme } from './theme';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return { r: 7, g: 138, b: 61 };
  const cleaned = hex.replace('#', '').trim();
  const normalized =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : cleaned;
  const int = parseInt(normalized, 16);
  if (Number.isNaN(int)) return { r: 7, g: 138, b: 61 };
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255,
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHex(hexA, hexB, weightA = 0.5) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightA));
  const r = Math.round(a.r * w + b.r * (1 - w));
  const g = Math.round(a.g * w + b.g * (1 - w));
  const bl = Math.round(a.b * w + b.b * (1 - w));
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Generates flat CSS custom property entries from the theme object and applies
 * them to document.documentElement.
 */
export function applyThemeTokens(activeTheme = defaultTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { colors, typography, spacing, radius, shadows, transitions, layout } = activeTheme;

  // Derived tonal shades anchored to primary & accent so editing colors.primary
  // or colors.accent updates every surface, tint, blob, hover, and footer.
  const primaryTintSoft = mixHex(colors.primary, colors.white, 0.07);
  const primaryTintMedium = mixHex(colors.primary, colors.white, 0.15);
  const primaryTintRich = mixHex(colors.primary, colors.white, 0.24);
  const primaryGlow = mixHex(colors.primary, colors.primaryLight, 0.45);
  const primaryHover = mixHex(colors.primary, '#000000', 0.8);
  const primaryContrast = mixHex(colors.primary, '#000000', 0.85);
  const accentContrast = mixHex(colors.accent, '#000000', 0.8);
  const accentHover = mixHex(colors.accent, colors.accentDark, 0.35);

  const vars = {
    // Brand Colors
    '--color-primary': colors.primary,
    '--color-primary-contrast': primaryContrast,
    '--color-primary-dark': colors.primaryDark,
    '--color-primary-light': colors.primaryLight,
    '--color-primary-hover': primaryHover,
    '--color-primary-soft': primaryTintSoft,
    '--color-primary-tint': primaryTintMedium,
    '--color-primary-rich': primaryTintRich,
    '--color-primary-glow': primaryGlow,
    '--color-primary-alpha-06': rgba(colors.primary, 0.06),
    '--color-primary-alpha-08': rgba(colors.primary, 0.08),
    '--color-primary-alpha-12': rgba(colors.primary, 0.12),
    '--color-primary-alpha-18': rgba(colors.primary, 0.18),
    '--color-primary-alpha-28': rgba(colors.primary, 0.28),

    '--color-secondary': colors.secondary,
    '--color-secondary-dark': colors.secondaryDark,

    '--color-accent': colors.accent,
    '--color-accent-contrast': accentContrast,
    '--color-accent-dark': colors.accentDark,
    '--color-accent-hover': accentHover,
    '--color-accent-alpha-10': rgba(colors.accent, 0.1),
    '--color-accent-alpha-18': rgba(colors.accent, 0.18),
    '--color-accent-alpha-28': rgba(colors.accent, 0.28),

    // Backgrounds & Surfaces
    '--color-background': colors.background,
    '--color-background-soft': colors.backgroundSoft,
    '--color-surface': colors.surface,
    '--color-surface-hover': mixHex(colors.primary, colors.surfaceHover, 0.1),
    '--color-surface-glass': rgba(colors.white, 0.92),

    // Text
    '--color-text-primary': colors.textPrimary,
    '--color-text-secondary': colors.textSecondary,
    '--color-text-on-dark': colors.white,
    '--color-text-on-dark-muted': rgba(colors.white, 0.82),

    // Borders & Status
    '--color-border': colors.border,
    '--color-border-strong': mixHex(colors.primary, colors.border, 0.32),
    '--color-success': colors.success,
    '--color-warning': colors.warning,
    '--color-error': colors.error,
    '--color-white': colors.white,
    '--color-black': colors.black,

    // Light White-to-Green Footer Tokens (theme-reactive)
    '--color-footer-border': mixHex(colors.primary, colors.border, 0.24),
    '--color-footer-wave': rgba(colors.primary, 0.1),
    '--color-footer-surface': primaryTintSoft,
    '--overlay-backdrop': rgba(colors.black, 0.42),

    // Centralized Gradients
    '--gradient-hero': `radial-gradient(circle at 80% 34%, ${rgba(colors.primary, 0.16)} 0%, ${rgba(
      colors.secondaryDark,
      0.58
    )} 34%, ${colors.backgroundSoft} 72%, ${colors.background} 100%)`,
    '--gradient-section-soft': `linear-gradient(180deg, ${colors.background} 0%, ${primaryTintSoft} 50%, ${colors.backgroundSoft} 100%)`,
    '--gradient-banner': `linear-gradient(135deg, ${colors.white} 0%, ${primaryTintSoft} 45%, ${primaryTintMedium} 100%)`,
    '--gradient-card-subtle': `linear-gradient(180deg, ${colors.white} 0%, ${mixHex(
      colors.primary,
      colors.white,
      0.03
    )} 100%)`,
    '--gradient-blob': `linear-gradient(145deg, ${rgba(colors.primary, 0.2)} 0%, ${rgba(
      colors.primaryLight,
      0.5
    )} 100%)`,
    '--gradient-footer': `linear-gradient(180deg, ${colors.white} 0%, ${primaryTintSoft} 48%, ${primaryTintMedium} 100%)`,

    // Typography
    '--font-family': typography.fontFamily,
    '--font-weight-heading': String(typography.headingWeight),
    '--font-weight-subheading': String(typography.subheadingWeight),
    '--font-weight-body': String(typography.bodyWeight),
    '--text-h1': typography.h1,
    '--text-h2': typography.h2,
    '--text-h3': typography.h3,
    '--text-body': typography.body,
    '--text-small': typography.small,
    '--text-xs': typography.xs,
    '--leading-heading': typography.lineHeightHeading,
    '--leading-body': typography.lineHeightBody,

    // Spacing
    '--space-xs': spacing.xs,
    '--space-sm': spacing.sm,
    '--space-md': spacing.md,
    '--space-lg': spacing.lg,
    '--space-xl': spacing.xl,
    '--space-2xl': spacing['2xl'],
    '--space-3xl': spacing['3xl'],

    // Radius
    '--radius-sm': radius.small,
    '--radius-md': radius.medium,
    '--radius-lg': radius.large,
    '--radius-xl': radius.extraLarge,
    '--radius-pill': radius.pill,

    // Shadows (layered ambient elevation + brand tint)
    '--shadow-sm': shadows.small,
    '--shadow-md': shadows.medium,
    '--shadow-lg': shadows.large,
    '--shadow-card': `${shadows.small}, 0 6px 20px ${rgba(colors.primary, 0.05)}`,
    '--shadow-card-hover': `${shadows.medium}, 0 12px 30px ${rgba(colors.primary, 0.1)}`,
    '--shadow-primary': `0 10px 24px ${rgba(colors.primary, 0.22)}`,
    '--shadow-accent': `0 10px 24px ${rgba(colors.accent, 0.24)}`,

    // Transitions
    '--transition-fast': transitions.fast,
    '--transition-normal': transitions.normal,
    '--transition-slow': transitions.slow,

    // Layout
    '--max-width': layout.maxWidth,
    '--container-width': layout.contentWidth,
    '--section-spacing': layout.sectionSpacing,
    '--section-spacing-mobile': layout.sectionSpacingMobile,
    '--card-padding': layout.cardPadding,
    '--header-height': layout.headerHeight,
  };

  Object.entries(vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
}

applyThemeTokens(defaultTheme);

export function ThemeProvider({ theme = defaultTheme, children }) {
  useIsomorphicLayoutEffect(() => {
    applyThemeTokens(theme);
  }, [theme]);

  return children;
}
