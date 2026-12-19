import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND_FACTS, CAPTURED_SCREENS } from '../assets/brandAssets.js';
import { BlurFocusText, WordRevealText } from '../components/AnimatedText.jsx';
import { DeviceMockup } from '../components/DeviceMockup.jsx';
import { SmoothTransition } from '../components/SmoothTransition.jsx';
import { WebsiteShowcase } from '../components/WebsiteShowcase.jsx';
import { SCENE_TIMING, videoTheme } from '../theme/videoTheme.js';

/**
 * Scene 02 — The Digital Product Reveal (2.0s – 5.5s)
 *
 * Presents the real Medicsys Pharmacy storefront inside Apple-style
 * desktop and smartphone hardware mockups on pure white studio space,
 * with parallax camera movement and crisp domain lockup.
 */
export const DigitalProductReveal = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = SCENE_TIMING.digitalReveal;

  const stageScale = interpolate(frame, [0, durationInFrames], [0.97, 1.03], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.cinematicEase,
  });

  const stageX = interpolate(frame, [0, durationInFrames], [18, -14], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.cinematicEase,
  });

  const dotPulse = 0.72 + 0.28 * Math.sin(frame * 0.22);

  return (
    <SmoothTransition
      durationInFrames={durationInFrames}
      fadeInFrames={SCENE_TIMING.transitionFrames}
      fadeOutFrames={SCENE_TIMING.transitionFrames}
      enterScale={0.985}
      exitScale={1.02}
    >
      <AbsoluteFill
        style={{
          backgroundColor: videoTheme.colors.background,
          alignItems: 'center',
          justifyContent: 'flex-start',
          paddingTop: 58,
          overflow: 'hidden',
        }}
      >
        {/* Subtle top-right emerald light accent */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: videoTheme.gradients.emeraldCornerBloom,
            pointerEvents: 'none',
          }}
        />

        {/* Editorial Headline + Website URL Lockup */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
            zIndex: 5,
          }}
        >
          <WordRevealText
            text="Your Pharmacy. Now Online."
            startFrame={5}
            wordStep={5}
            wordDuration={15}
            accentWords={['Online.']}
            accentColor={videoTheme.colors.emerald}
            style={{
              fontSize: 64,
              fontWeight: videoTheme.typography.weights.extrabold,
              letterSpacing: videoTheme.typography.tracking.tight,
              lineHeight: videoTheme.typography.lineHeights.tight,
              color: videoTheme.colors.deepGreen,
            }}
          />

          <BlurFocusText startFrame={16} duration={16} risePx={10} initialBlur={8}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 28px',
                borderRadius: 999,
                backgroundColor: videoTheme.colors.lightMint,
                border: `1.5px solid ${videoTheme.colors.border}`,
                boxShadow: videoTheme.shadows.softPill,
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  backgroundColor: videoTheme.colors.tomatoRed,
                  opacity: dotPulse,
                }}
              />
              <span
                style={{
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: 28,
                  fontWeight: videoTheme.typography.weights.bold,
                  letterSpacing: videoTheme.typography.tracking.snug,
                  color: videoTheme.colors.darkGreen,
                }}
              >
                {BRAND_FACTS.websiteDomain}
              </span>
            </div>
          </BlurFocusText>
        </div>

        {/* Multi-device Studio Hardware Stage */}
        <div
          style={{
            position: 'relative',
            width: 1420,
            height: 700,
            marginTop: 34,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-start',
            transform: `translate3d(${stageX}px, 0, 0) scale(${stageScale})`,
            transformOrigin: 'center center',
            zIndex: 3,
          }}
        >
          {/* Desktop Hardware Mockup */}
          <div style={{ transform: 'translate3d(-74px, 0, 0)' }}>
            <DeviceMockup
              variant="desktop"
              width={1030}
              height={620}
              startFrame={6}
              floatAmplitude={4}
            >
              <WebsiteShowcase
                screens={[
                  CAPTURED_SCREENS.desktopHero,
                  CAPTURED_SCREENS.desktopServices,
                  CAPTURED_SCREENS.desktopProducts,
                ]}
                totalFrames={durationInFrames - 8}
                zoomStart={1.0}
                zoomEnd={1.06}
                panXStart={8}
                panXEnd={-10}
              />
            </DeviceMockup>
          </div>

          {/* Floating Foreground Smartphone Mockup */}
          <div
            style={{
              position: 'absolute',
              right: 76,
              top: 52,
              zIndex: 6,
            }}
          >
            <DeviceMockup
              variant="mobile"
              width={292}
              height={592}
              startFrame={16}
              floatAmplitude={6}
            >
              <WebsiteShowcase
                screens={[
                  CAPTURED_SCREENS.mobileHero,
                  CAPTURED_SCREENS.mobilePopular,
                ]}
                totalFrames={durationInFrames - 18}
                zoomStart={1.0}
                zoomEnd={1.05}
                panXStart={0}
                panXEnd={-4}
              />
            </DeviceMockup>
          </div>
        </div>
      </AbsoluteFill>
    </SmoothTransition>
  );
};
