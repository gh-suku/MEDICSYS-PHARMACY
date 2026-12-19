import React from 'react';
import { MapPin } from 'lucide-react';
import { AbsoluteFill } from 'remotion';
import { BRAND_FACTS } from '../assets/brandAssets.js';
import { BlurFocusText, MaskedRevealText, RiseUpText } from '../components/AnimatedText.jsx';
import { ClinicConcept } from '../components/ClinicConcept.jsx';
import { SmoothTransition } from '../components/SmoothTransition.jsx';
import { SCENE_TIMING, videoTheme } from '../theme/videoTheme.js';

/**
 * Scene 03 — Physical Pharmacy & Clinic Reveal (5.5s – 8.5s)
 *
 * Smooth cinematic reveal of the white-and-emerald physical Pharmacy & Clinic
 * conceptual architectural pavilion in Satanpur, Samastipur, Bihar.
 */
export const PhysicalStoreReveal = () => {
  const { durationInFrames } = SCENE_TIMING.physicalStore;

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
        {/* Soft studio clinic floor & ambient radial glow */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: videoTheme.gradients.clinicGlow,
            pointerEvents: 'none',
          }}
        />

        {/* Editorial Headline & Location Header */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            zIndex: 4,
          }}
        >
          <BlurFocusText startFrame={4} duration={16} risePx={10} initialBlur={10}>
            <span
              style={{
                fontFamily: videoTheme.typography.fontFamily,
                fontSize: 30,
                fontWeight: videoTheme.typography.weights.semibold,
                color: videoTheme.colors.emerald,
                letterSpacing: videoTheme.typography.tracking.snug,
              }}
            >
              Coming Closer to You.
            </span>
          </BlurFocusText>

          <MaskedRevealText startFrame={11} duration={18}>
            <h2
              style={{
                margin: 0,
                fontFamily: videoTheme.typography.fontFamily,
                fontSize: 60,
                fontWeight: videoTheme.typography.weights.black,
                letterSpacing: videoTheme.typography.tracking.tight,
                lineHeight: videoTheme.typography.lineHeights.tight,
                color: videoTheme.colors.deepGreen,
                textAlign: 'center',
              }}
            >
              {BRAND_FACTS.clinicUpper}
            </h2>
          </MaskedRevealText>

          <RiseUpText startFrame={20} duration={16} distance={18}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 24px',
                borderRadius: 999,
                backgroundColor: videoTheme.colors.lightMint,
                border: `1.5px solid ${videoTheme.colors.border}`,
                boxShadow: videoTheme.shadows.softPill,
              }}
            >
              <MapPin
                size={20}
                color={videoTheme.colors.tomatoRed}
                strokeWidth={2.4}
              />
              <span
                style={{
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: 20,
                  fontWeight: videoTheme.typography.weights.bold,
                  letterSpacing: videoTheme.typography.tracking.wide,
                  color: videoTheme.colors.darkGreen,
                }}
              >
                {BRAND_FACTS.locationUpper}
              </span>
            </div>
          </RiseUpText>
        </div>

        {/* Architectural Pavilion Visualization */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            justifyContent: 'center',
            marginTop: 42,
            zIndex: 3,
          }}
        >
          <ClinicConcept startFrame={8} durationInFrames={durationInFrames} />
        </div>
      </AbsoluteFill>
    </SmoothTransition>
  );
};
