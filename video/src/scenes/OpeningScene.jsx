import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { LogoReveal } from '../components/LogoReveal.jsx';
import { SmoothTransition } from '../components/SmoothTransition.jsx';
import { TypingText } from '../components/TypingText.jsx';
import { SCENE_TIMING, videoTheme } from '../theme/videoTheme.js';

/**
 * Scene 01 — The Opening (0.0s – 2.0s)
 *
 * Pure white studio opening, subtle emerald-green atmospheric light,
 * smooth hairline draw, character-by-character Apple text reveal,
 * and subtle Medicsys Pharmacy logo reveal.
 */
export const OpeningScene = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = SCENE_TIMING.opening;

  const ambientOpacity = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const lineProgress = interpolate(frame, [3, 28], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const lineOpacity = interpolate(frame, [2, 10, 52, 64], [0, 1, 1, 0.25], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SmoothTransition
      durationInFrames={durationInFrames}
      fadeOutFrames={SCENE_TIMING.transitionFrames}
      skipEnterFade
      enterScale={1}
      exitScale={1.03}
    >
      <AbsoluteFill
        style={{
          backgroundColor: videoTheme.colors.background,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        {/* Subtle emerald atmospheric radial light */}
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
            gap: 32,
            zIndex: 2,
          }}
        >
          {/* Subtle brand mark reveal */}
          <LogoReveal
            startFrame={18}
            size={74}
            showWordmark={false}
            showCardBacking
          />

          {/* Smooth emerald hairline drawing across center */}
          <div
            style={{
              width: 540,
              height: 2,
              overflow: 'hidden',
              display: 'flex',
              justifyContent: 'center',
              opacity: lineOpacity,
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                borderRadius: 999,
                background: `linear-gradient(90deg, rgba(7,138,61,0) 0%, ${videoTheme.colors.emerald} 50%, rgba(7,138,61,0) 100%)`,
                transform: `scaleX(${lineProgress})`,
                transformOrigin: 'center center',
              }}
            />
          </div>

          {/* Apple-style character-by-character text reveal */}
          <div style={{ textAlign: 'center', paddingInline: 48 }}>
            <TypingText
              text="Something New Is Coming."
              startFrame={6}
              charStep={1.15}
              charDuration={10}
              accentText="New"
              accentColor={videoTheme.colors.emerald}
              color={videoTheme.colors.deepGreen}
              style={{
                fontSize: 70,
                fontWeight: videoTheme.typography.weights.bold,
                letterSpacing: videoTheme.typography.tracking.tight,
                lineHeight: videoTheme.typography.lineHeights.tight,
              }}
            />
          </div>
        </div>
      </AbsoluteFill>
    </SmoothTransition>
  );
};
