import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND_FACTS } from '../assets/brandAssets.js';
import {
  BlurFocusText,
  MaskedRevealText,
  RiseUpText,
  ScaleHeroText,
} from '../components/AnimatedText.jsx';
import { SmoothTransition } from '../components/SmoothTransition.jsx';
import { TypingText } from '../components/TypingText.jsx';
import { SCENE_TIMING, videoTheme } from '../theme/videoTheme.js';

/**
 * Scene 04 — The Grand Launch Announcement (8.5s – 12.5s)
 *
 * Hero Apple keynote launch-date typography reveal:
 * "MARK YOUR CALENDAR" -> monumental "21" -> "DECEMBER 2026" ->
 * "WE GO LIVE." -> Tomato-red highlighted "WEBSITE + STORE + CLINIC".
 */
export const LaunchDateReveal = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = SCENE_TIMING.launchDate;

  const haloScale = interpolate(frame, [12, 48], [0.78, 1.06], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const haloOpacity = interpolate(frame, [10, 26, 112, 128], [0, 1, 1, 0.4], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const ruleProgress = interpolate(frame, [30, 52], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const liveDotScale = 0.85 + 0.15 * Math.sin(frame * 0.25);

  return (
    <SmoothTransition
      durationInFrames={durationInFrames}
      fadeInFrames={SCENE_TIMING.transitionFrames}
      fadeOutFrames={SCENE_TIMING.transitionFrames}
      enterScale={0.98}
      exitScale={1.02}
    >
      <AbsoluteFill
        style={{
          backgroundColor: videoTheme.colors.background,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {/* Subtle emerald ambient halo behind giant numeral */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: videoTheme.gradients.emeraldAmbient,
            transform: `scale(${haloScale})`,
            opacity: haloOpacity,
            pointerEvents: 'none',
          }}
        />

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 28,
            zIndex: 3,
            paddingInline: 60,
          }}
        >
          {/* Eyebrow Announcement */}
          <BlurFocusText startFrame={4} duration={16} risePx={10} initialBlur={10}>
            <span
              style={{
                fontFamily: videoTheme.typography.fontFamily,
                fontSize: 22,
                fontWeight: videoTheme.typography.weights.bold,
                letterSpacing: videoTheme.typography.tracking.eyebrow,
                color: videoTheme.colors.darkGreen,
              }}
            >
              MARK YOUR CALENDAR
            </span>
          </BlurFocusText>

          {/* Monumental Launch Date Lockup */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 44,
              marginTop: -6,
            }}
          >
            <ScaleHeroText startFrame={12} initialScale={0.76}>
              <div
                style={{
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: videoTheme.typography.sizes.heroNumeral,
                  fontWeight: videoTheme.typography.weights.black,
                  lineHeight: 0.88,
                  letterSpacing: '-0.055em',
                  color: videoTheme.colors.emerald,
                  textShadow: '0 24px 60px rgba(7, 138, 61, 0.14)',
                }}
              >
                {BRAND_FACTS.launchDay}
              </div>
            </ScaleHeroText>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 16,
              }}
            >
              <TypingText
                text={BRAND_FACTS.launchMonthYear}
                startFrame={20}
                charStep={1.3}
                charDuration={10}
                color={videoTheme.colors.deepGreen}
                accentText="2026"
                accentColor={videoTheme.colors.emerald}
                style={{
                  fontSize: 66,
                  fontWeight: videoTheme.typography.weights.black,
                  letterSpacing: '0.03em',
                  lineHeight: 1.0,
                  justifyContent: 'flex-start',
                }}
              />

              {/* Emerald Hairline Rule */}
              <div
                style={{
                  width: 460,
                  height: 3,
                  borderRadius: 999,
                  backgroundColor: videoTheme.colors.emerald,
                  transform: `scaleX(${ruleProgress})`,
                  transformOrigin: 'left center',
                }}
              />

              <MaskedRevealText startFrame={42} duration={16}>
                <div
                  style={{
                    fontFamily: videoTheme.typography.fontFamily,
                    fontSize: 54,
                    fontWeight: videoTheme.typography.weights.extrabold,
                    letterSpacing: videoTheme.typography.tracking.tight,
                    lineHeight: 1.05,
                    color: videoTheme.colors.darkGreen,
                  }}
                >
                  WE GO LIVE.
                </div>
              </MaskedRevealText>
            </div>
          </div>

          {/* Tomato-Red Highlighted Scope Pill */}
          <RiseUpText startFrame={58} duration={16} distance={22}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 16,
                padding: '15px 38px',
                borderRadius: 999,
                backgroundColor: videoTheme.colors.background,
                border: `2px solid ${videoTheme.colors.tomatoRed}`,
                boxShadow: videoTheme.shadows.tomatoAccent,
                marginTop: 8,
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 999,
                  backgroundColor: videoTheme.colors.tomatoRed,
                  transform: `scale(${liveDotScale})`,
                }}
              />
              <span
                style={{
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: 24,
                  fontWeight: videoTheme.typography.weights.extrabold,
                  letterSpacing: videoTheme.typography.tracking.wide,
                  color: videoTheme.colors.deepGreen,
                }}
              >
                WEBSITE{' '}
                <span style={{ color: videoTheme.colors.tomatoRed }}>+</span>{' '}
                STORE{' '}
                <span style={{ color: videoTheme.colors.tomatoRed }}>+</span>{' '}
                CLINIC
              </span>
            </div>
          </RiseUpText>
        </div>
      </AbsoluteFill>
    </SmoothTransition>
  );
};
