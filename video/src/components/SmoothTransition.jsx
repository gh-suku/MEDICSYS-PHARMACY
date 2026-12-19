import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { videoTheme } from '../theme/videoTheme.js';

/**
 * Smooth Apple-style optical cross-transition wrapper.
 * Handles entrance dissolve + subtle zoom drift + exit dissolve on pure white
 * so zero black frames or abrupt hard cuts ever occur.
 */
export const SmoothTransition = ({
  children,
  durationInFrames,
  fadeInFrames = 8,
  fadeOutFrames = 8,
  enterScale = 0.985,
  exitScale = 1.018,
  skipEnterFade = false,
  skipExitFade = false,
  backgroundColor = videoTheme.colors.background,
}) => {
  const frame = useCurrentFrame();

  const enterOpacity = skipEnterFade
    ? 1
    : interpolate(frame, [0, fadeInFrames], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: videoTheme.motion.appleOut,
      });

  const exitStart = Math.max(0, durationInFrames - fadeOutFrames);
  const exitOpacity = skipExitFade
    ? 1
    : interpolate(frame, [exitStart, durationInFrames], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: videoTheme.motion.appleInOut,
      });

  const scaleIn = skipEnterFade
    ? 1
    : interpolate(frame, [0, fadeInFrames + 6], [enterScale, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: videoTheme.motion.appleOut,
      });

  const scaleOut = skipExitFade
    ? 1
    : interpolate(frame, [exitStart, durationInFrames], [1, exitScale], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: videoTheme.motion.appleInOut,
      });

  const exitBlur = skipExitFade
    ? 0
    : interpolate(frame, [exitStart, durationInFrames], [0, 5], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: videoTheme.motion.appleInOut,
      });

  const opacity = enterOpacity * exitOpacity;
  const combinedScale = scaleIn * scaleOut;

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        opacity,
        transform: `scale(${combinedScale})`,
        filter: exitBlur > 0.15 ? `blur(${exitBlur.toFixed(2)}px)` : 'none',
        willChange: 'transform, opacity, filter',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
