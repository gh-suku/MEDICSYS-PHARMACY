/**
 * Centralized Video Theme & Timeline Configuration — Single Source of Truth
 *
 * Imports core brand colors and design tokens directly from the Medicsys Pharmacy
 * web application (`../../../src/theme/theme.js`) so the commercial strictly
 * preserves the live 60 / 30 / 10 visual identity.
 */
import { Easing } from 'remotion';
import { theme as siteTheme } from '../../../src/theme/theme.js';

export const VIDEO_SPECS = {
  id: 'MediSysLaunchFilm',
  width: 1920,
  height: 1080,
  fps: 30,
  durationSeconds: 15,
  durationInFrames: 450, // Strictly 15.0s * 30fps = 450 frames
};

/**
 * Configurable scene windows (in frames @ 30fps).
 * Overlapping boundary frames enable smooth cross-optical transitions while keeping
 * total composition duration strictly <= 450 frames (15.0 seconds).
 */
export const SCENE_TIMING = {
  transitionFrames: 8,
  opening: {
    startFrame: 0,
    durationInFrames: 66, // 0.00s - 2.20s (primary 0.0s - 2.0s + 6f dissolve out)
  },
  digitalReveal: {
    startFrame: 58,
    durationInFrames: 113, // 1.93s - 5.70s (primary 2.0s - 5.5s)
  },
  physicalStore: {
    startFrame: 163,
    durationInFrames: 98, // 5.43s - 8.70s (primary 5.5s - 8.5s)
  },
  launchDate: {
    startFrame: 253,
    durationInFrames: 128, // 8.43s - 12.70s (primary 8.5s - 12.5s)
  },
  finalBrand: {
    startFrame: 373,
    durationInFrames: 77, // 12.43s - 15.00s (ends strictly at frame 450)
  },
};

export const videoTheme = {
  colors: {
    // 60% Clean Pure White & Soft Botanical / Light Healthcare Mint
    background: siteTheme.colors.background, // #FFFFFF
    backgroundSoft: siteTheme.colors.backgroundSoft, // #F8FCF8
    surface: siteTheme.colors.surface, // #FFFFFF
    lightMint: siteTheme.colors.secondary, // #EFF9F0
    softMint: siteTheme.colors.primaryLight, // #B8F0B7
    paleMint: siteTheme.colors.secondaryDark, // #DDF6DD
    border: siteTheme.colors.border, // #DCECE0

    // 30% Pharmacy Emerald Green & Dark Pharmacy Green
    emerald: siteTheme.colors.primary, // #078A3D
    darkGreen: siteTheme.colors.primaryDark, // #075C35
    deepGreen: siteTheme.colors.textPrimary, // #064B32
    mutedSlate: siteTheme.colors.textSecondary, // #53665B

    // 10% Tomato Red selective emphasis (launch date & live badge accents)
    tomatoRed: '#FF6347',
    brandRed: siteTheme.colors.accent, // #F3272F
    brandRedDark: siteTheme.colors.accentDark, // #DE2028

    // Neutral studio ink & device hardware finishes
    ink: '#0F1A14',
    titaniumLight: '#F3F5F4',
    titaniumMid: '#D7DFDA',
    bezelDark: '#131A16',
    glassTint: 'rgba(255, 255, 255, 0.86)',
  },

  gradients: {
    whiteStudio: '#FFFFFF',
    emeraldAmbient:
      'radial-gradient(ellipse 68% 68% at 50% 48%, rgba(184, 240, 183, 0.28) 0%, rgba(239, 249, 240, 0.18) 42%, rgba(255, 255, 255, 0) 85%)',
    emeraldCornerBloom:
      'radial-gradient(circle at 74% 38%, rgba(7, 138, 61, 0.085) 0%, rgba(184, 240, 183, 0.18) 34%, rgba(255, 255, 255, 0) 68%)',
    clinicGlow:
      'radial-gradient(ellipse at 50% 62%, rgba(239, 249, 240, 0.92) 0%, rgba(255, 255, 255, 0) 72%)',
    tomatoPulseGlow:
      'radial-gradient(circle at 50% 50%, rgba(255, 99, 71, 0.16) 0%, rgba(255, 99, 71, 0) 65%)',
    deviceGlassSheen:
      'linear-gradient(120deg, rgba(255, 255, 255, 0) 28%, rgba(255, 255, 255, 0.38) 48%, rgba(255, 255, 255, 0) 66%)',
  },

  typography: {
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    weights: {
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
      extrabold: 800,
      black: 900,
    },
    sizes: {
      heroNumeral: 300,
      displayXL: 108,
      displayLG: 84,
      displayMD: 64,
      headline: 48,
      subhead: 32,
      body: 24,
      pill: 20,
      eyebrow: 18,
      micro: 14,
    },
    tracking: {
      ultraTight: '-0.045em',
      tight: '-0.03em',
      snug: '-0.02em',
      normal: '-0.005em',
      wide: '0.16em',
      eyebrow: '0.24em',
    },
    lineHeights: {
      tight: 1.02,
      headline: 1.1,
      body: 1.4,
    },
  },

  shadows: {
    deviceDesktop:
      '0 44px 96px -22px rgba(6, 75, 50, 0.18), 0 18px 38px -12px rgba(17, 17, 17, 0.08), 0 0 0 1px rgba(220, 236, 224, 0.9)',
    devicePhone:
      '0 36px 76px -16px rgba(6, 75, 50, 0.24), 0 14px 32px -8px rgba(17, 17, 17, 0.12), 0 0 0 1px rgba(215, 223, 218, 0.95)',
    floatingCard:
      '0 22px 48px -14px rgba(7, 138, 61, 0.16), 0 6px 18px rgba(17, 17, 17, 0.05)',
    softPill:
      '0 12px 30px -10px rgba(7, 138, 61, 0.18), 0 2px 6px rgba(6, 75, 50, 0.06)',
    tomatoAccent:
      '0 14px 34px -10px rgba(255, 99, 71, 0.34)',
  },

  motion: {
    // Apple keynote easing curves
    appleOut: Easing.bezier(0.16, 1, 0.3, 1),
    appleInOut: Easing.bezier(0.65, 0, 0.35, 1),
    cinematicEase: Easing.bezier(0.22, 1, 0.36, 1),
    // Spring configurations for Remotion spring()
    springs: {
      crisp: { damping: 22, stiffness: 160, mass: 0.85 },
      heroScale: { damping: 18, stiffness: 120, mass: 1.0 },
      gentleFloat: { damping: 28, stiffness: 90, mass: 1.1 },
    },
    durations: {
      fast: 12,
      medium: 20,
      slow: 30,
      charStagger: 1.15,
      wordStagger: 4,
    },
  },
};
