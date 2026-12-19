import React from 'react';
import { Globe, MapPin } from 'lucide-react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND_FACTS } from '../assets/brandAssets.js';
import { BlurFocusText, RiseUpText } from '../components/AnimatedText.jsx';
import { LogoReveal } from '../components/LogoReveal.jsx';
import { SmoothTransition } from '../components/SmoothTransition.jsx';
import { SCENE_TIMING, videoTheme } from '../theme/videoTheme.js';

/**
 * Scene 05 — Final Brand Signature (12.5s – 15.0s)
 *
 * Clean white studio lockup presenting the official Medicsys Pharmacy logo,
 * tagline ("Healthcare, Reimagined."), launch date, website URL, and location,
 * holding crisp legibility before an elegant final fade to white.
 */
export const FinalBrandScene = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = SCENE_TIMING.finalBrand;

  const dividerProgress = interpolate(frame, [16, 32], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  // Keep logo, tagline & URL crisp through ~14.77s, then softly feather toward pure white
  const finalWhiteFade = interpolate(
    frame,
    [durationInFrames - 7, durationInFrames],
    [0, 0.56],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: videoTheme.motion.appleInOut,
    }
  );

  const ambientOpacity = interpolate(
    frame,
    [0, 12, durationInFrames - 16, durationInFrames],
    [0.5, 0.72, 0.72, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }
  );

  return (
    <SmoothTransition
      durationInFrames={durationInFrames}
      fadeInFrames={SCENE_TIMING.transitionFrames}
      skipExitFade
      enterScale={0.985}
      exitScale={1}
    >
      <AbsoluteFill
        style={{
          backgroundColor: videoTheme.colors.background,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: videoTheme.gradients.emeraldAmbient,
            opacity: ambientOpacity,
            pointerEvents: 'none',
          }}
        />

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 24,
            zIndex: 2,
          }}
        >
          {/* Official Centered Brand Emblem & Wordmark */}
          <LogoReveal
            startFrame={4}
            size={104}
            showWordmark
            wordmarkLayout="stacked"
            uppercaseWordmark
            wordmarkColor={videoTheme.colors.deepGreen}
            pharmacyColor={videoTheme.colors.brandRed}
            showCardBacking
          />

          {/* Main Tagline */}
          <BlurFocusText startFrame={11} duration={16} risePx={12} initialBlur={10}>
            <div
              style={{
                fontFamily: videoTheme.typography.fontFamily,
                fontSize: 44,
                fontWeight: videoTheme.typography.weights.bold,
                letterSpacing: videoTheme.typography.tracking.snug,
                color: videoTheme.colors.emerald,
              }}
            >
              {BRAND_FACTS.tagline}
            </div>
          </BlurFocusText>

          {/* Minimalist Divider */}
          <div
            style={{
              width: 140,
              height: 2,
              borderRadius: 999,
              backgroundColor: videoTheme.colors.border,
              transform: `scaleX(${dividerProgress})`,
              transformOrigin: 'center center',
            }}
          />

          {/* Launch Date, Website & Location End Lockup */}
          <RiseUpText startFrame={16} duration={16} distance={18}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 18,
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    backgroundColor: videoTheme.colors.tomatoRed,
                  }}
                />
                <span
                  style={{
                    fontFamily: videoTheme.typography.fontFamily,
                    fontSize: 28,
                    fontWeight: videoTheme.typography.weights.extrabold,
                    letterSpacing: '0.14em',
                    color: videoTheme.colors.deepGreen,
                  }}
                >
                  {BRAND_FACTS.launchDateFull}
                </span>
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '13px 34px',
                  borderRadius: 999,
                  backgroundColor: videoTheme.colors.emerald,
                  boxShadow: videoTheme.shadows.softPill,
                }}
              >
                <Globe size={22} color={videoTheme.colors.background} strokeWidth={2.2} />
                <span
                  style={{
                    fontFamily: videoTheme.typography.fontFamily,
                    fontSize: 28,
                    fontWeight: videoTheme.typography.weights.bold,
                    letterSpacing: '-0.01em',
                    color: videoTheme.colors.background,
                  }}
                >
                  {BRAND_FACTS.websiteDomain}
                </span>
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  color: videoTheme.colors.mutedSlate,
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: 22,
                  fontWeight: videoTheme.typography.weights.medium,
                }}
              >
                <MapPin size={18} color={videoTheme.colors.emerald} strokeWidth={2.2} />
                <span>{BRAND_FACTS.locationShort}</span>
              </div>
            </div>
          </RiseUpText>
        </div>

        {/* Gentle final fade-to-white veil */}
        <AbsoluteFill
          style={{
            backgroundColor: videoTheme.colors.background,
            opacity: finalWhiteFade,
            pointerEvents: 'none',
            zIndex: 10,
          }}
        />
      </AbsoluteFill>
    </SmoothTransition>
  );
};
