/**
 * Centralized Design System Configuration — Single Source of Truth
 *
 * APPLICATION IDENTITY & DESIGN RULES FOR NEW PAGES / FEATURES:
 * - Application: Medicsys Pharmacy (medicsyspharmacy.in) — frontend healthcare storefront.
 * - Color Distribution (60-30-10):
 *     60% Light backgrounds & surfaces (`background`, `backgroundSoft`, `secondary`, `surface`)
 *     30% Pharmacy green brand identity (`primary`, `primaryDark`, `primaryLight`, `textPrimary`)
 *     10% Tomato-red selective highlights (`accent`, `accentDark`) — primary CTAs & keyword emphasis only.
 * - Usage Rule: Never hardcode hex values, border radii, shadows, or spacing in components.
 *   Always use CSS variables injected by ThemeProvider (`--color-primary`, `--color-accent`,
 *   `--color-surface`, `--radius-lg`, `--radius-xl`, `--shadow-card`, `--space-*`) and shared
 *   classes (`.card`, `.btn--primary`, `.btn--accent`, `.btn--secondary`, `.eyebrow-badge`).
 * - See DESIGN_SYSTEM.md at the project root for full component & route authoring instructions.
 */
export const theme = {
  colors: {
    // 30% Pharmacy Green brand palette
    primary: "#078A3D",
    primaryDark: "#075C35",
    primaryLight: "#B8F0B7",

    // 60% Clean Light & Soft Green backgrounds
    secondary: "#EFF9F0",
    secondaryDark: "#DDF6DD",

    // 10% Tomato Red selective accents
    accent: "#F3272F",
    accentDark: "#DE2028",

    // Core surfaces & backgrounds
    background: "#FFFFFF",
    backgroundSoft: "#F8FCF8",
    surface: "#FFFFFF",
    surfaceHover: "#EFF9F0",

    // Typography hierarchy
    textPrimary: "#064B32",
    textSecondary: "#53665B",

    // Structural borders & states
    border: "#DCECE0",
    success: "#078A3D",
    warning: "#E5A000",
    error: "#DE2028",

    white: "#FFFFFF",
    black: "#111111",
  },

  typography: {
    fontFamily: "'Inter', 'Noto Sans Devanagari', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",

    headingWeight: 700,
    subheadingWeight: 600,
    bodyWeight: 400,

    h1: "clamp(2.35rem, 4.4vw, 3.65rem)",
    h2: "clamp(1.85rem, 3.4vw, 2.75rem)",
    h3: "1.3rem",
    body: "1rem",
    small: "0.875rem",
    xs: "0.78rem",

    lineHeightHeading: "1.15",
    lineHeightBody: "1.6",
  },

  spacing: {
    xs: "4px",
    sm: "8px",
    md: "16px",
    lg: "24px",
    xl: "32px",
    "2xl": "48px",
    "3xl": "64px",
  },

  radius: {
    small: "10px",
    medium: "18px",
    large: "24px",
    extraLarge: "36px",
    pill: "999px",
  },

  shadows: {
    small: "0 4px 16px rgba(0, 0, 0, 0.045), 0 1px 3px rgba(0, 0, 0, 0.03)",
    medium: "0 10px 28px rgba(0, 0, 0, 0.075), 0 2px 6px rgba(0, 0, 0, 0.04)",
    large: "0 18px 42px rgba(0, 0, 0, 0.10), 0 4px 12px rgba(0, 0, 0, 0.04)",
  },

  transitions: {
    fast: "150ms ease",
    normal: "250ms ease",
    slow: "400ms ease",
  },

  layout: {
    maxWidth: "1440px",
    contentWidth: "1280px",
    sectionSpacing: "80px",
    sectionSpacingMobile: "52px",
    cardPadding: "26px",
    headerHeight: "76px",
  },

  breakpoints: {
    mobile: 640,
    tablet: 960,
    desktop: 1200,
  },
};
