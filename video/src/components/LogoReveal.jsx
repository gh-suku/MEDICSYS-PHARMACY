import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { videoTheme } from '../theme/videoTheme.js';
import { BRAND_FACTS } from '../assets/brandAssets.js';

/**
 * Reusable Medicsys Pharmacy Emblem & Wordmark Reveal
 *
 * Uses the exact vector cross + botanical leaf + accent dot geometry from
 * `src/components/BrandLogo.jsx` and `public/images/medicsys-logo.svg`
 * without altering proportions or brand colors.
 */
export const LogoReveal = ({
  startFrame = 0,
  size = 84,
  showWordmark = true,
  wordmarkLayout = 'horizontal', // 'horizontal' | 'stacked'
  uppercaseWordmark = false,
  wordmarkColor = videoTheme.colors.deepGreen,
  pharmacyColor = videoTheme.colors.brandRed,
  showCardBacking = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const emblemSpring = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: videoTheme.motion.springs.crisp,
  });

  const emblemOpacity = interpolate(frame, [startFrame, startFrame + 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const emblemBlur = interpolate(frame, [startFrame, startFrame + 14], [10, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const dotSpring = spring({
    frame: Math.max(0, frame - (startFrame + 6)),
    fps,
    config: { damping: 14, stiffness: 200, mass: 0.7 },
  });

  const wordmarkProgress = interpolate(frame, [startFrame + 5, startFrame + 21], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const scale = interpolate(emblemSpring, [0, 1], [0.82, 1]);
  const wordmarkY = interpolate(wordmarkProgress, [0, 1], [14, 0]);
  const wordmarkBlur = interpolate(wordmarkProgress, [0, 1], [6, 0]);

  const primaryLabel = uppercaseWordmark ? 'MEDICSYS' : 'Medicsys';
  const secondaryLabel = uppercaseWordmark ? 'PHARMACY' : 'Pharmacy';
  const isStacked = wordmarkLayout === 'stacked';

  return (
    <div
      aria-label={BRAND_FACTS.brandName}
      style={{
        display: 'inline-flex',
        flexDirection: isStacked ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: isStacked ? size * 0.22 : size * 0.28,
        fontFamily: videoTheme.typography.fontFamily,
      }}
    >
      <div
        style={{
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.26),
          backgroundColor: showCardBacking ? videoTheme.colors.surface : 'transparent',
          border: showCardBacking ? `1.5px solid ${videoTheme.colors.border}` : 'none',
          boxShadow: showCardBacking ? videoTheme.shadows.softPill : 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: showCardBacking ? Math.round(size * 0.14) : 0,
          opacity: emblemOpacity,
          transform: `scale(${scale})`,
          filter: emblemBlur > 0.15 ? `blur(${emblemBlur.toFixed(2)}px)` : 'none',
          willChange: 'transform, opacity, filter',
        }}
      >
        <svg
          viewBox="0 0 44 44"
          fill="none"
          style={{ width: '100%', height: '100%', display: 'block' }}
        >
          <path
            d="M17 4H27V17H40V27H27V40H17V27H4V17H17V4Z"
            fill={videoTheme.colors.emerald}
          />
          <path
            d="M15.5 27.5C15.5 20 21 14.5 28.5 14.5C28.5 22 23 27.5 15.5 27.5Z"
            fill={videoTheme.colors.surface}
          />
          <path
            d="M16 27C19.5 23.5 23.5 19.5 27 16"
            stroke={videoTheme.colors.emerald}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle
            cx="34.5"
            cy="9.5"
            r={4.2 * interpolate(dotSpring, [0, 1], [0.2, 1])}
            fill={pharmacyColor}
          />
        </svg>
      </div>

      {showWordmark && (
        <div
          style={{
            display: 'flex',
            flexDirection: isStacked ? 'row' : 'column',
            alignItems: isStacked ? 'baseline' : 'flex-start',
            gap: isStacked ? '0.42em' : '0.02em',
            lineHeight: 1.04,
            opacity: wordmarkProgress,
            transform: `translate3d(0, ${wordmarkY}px, 0)`,
            filter: wordmarkBlur > 0.15 ? `blur(${wordmarkBlur.toFixed(2)}px)` : 'none',
            willChange: 'transform, opacity, filter',
          }}
        >
          <span
            style={{
              fontSize: isStacked ? Math.round(size * 0.46) : Math.round(size * 0.44),
              fontWeight: videoTheme.typography.weights.extrabold,
              letterSpacing: uppercaseWordmark ? '0.04em' : '-0.03em',
              color: wordmarkColor,
            }}
          >
            {primaryLabel}
          </span>
          <span
            style={{
              fontSize: isStacked ? Math.round(size * 0.46) : Math.round(size * 0.34),
              fontWeight: isStacked
                ? videoTheme.typography.weights.extrabold
                : videoTheme.typography.weights.bold,
              letterSpacing: uppercaseWordmark ? '0.04em' : '-0.02em',
              color: pharmacyColor,
            }}
          >
            {secondaryLabel}
          </span>
        </div>
      )}
    </div>
  );
};
