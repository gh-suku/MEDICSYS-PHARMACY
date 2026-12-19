import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { videoTheme } from '../theme/videoTheme.js';

/**
 * Apple-style Character-by-Character Reveal
 *
 * Each glyph glides subtly upward from a soft optical blur into crisp focus
 * without artificial terminal cursors.
 */
export const TypingText = ({
  text,
  startFrame = 0,
  charDuration = 9,
  charStep = videoTheme.motion.durations.charStagger,
  style = {},
  color = videoTheme.colors.deepGreen,
  accentText = '',
  accentColor = videoTheme.colors.emerald,
  risePx = 12,
  maxBlur = 5,
}) => {
  const frame = useCurrentFrame();
  const accentIndex = accentText ? text.indexOf(accentText) : -1;
  const accentEnd = accentIndex >= 0 ? accentIndex + accentText.length : -1;

  return (
    <span
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        fontFamily: videoTheme.typography.fontFamily,
        color,
        ...style,
      }}
    >
      {Array.from(text).map((char, index) => {
        const cStart = startFrame + index * charStep;
        const progress = interpolate(frame, [cStart, cStart + charDuration], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: videoTheme.motion.appleOut,
        });
        const opacity = interpolate(progress, [0, 0.35, 1], [0, 0.72, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const translateY = interpolate(progress, [0, 1], [risePx, 0]);
        const blur = interpolate(progress, [0, 1], [maxBlur, 0]);
        const isAccented = accentIndex >= 0 && index >= accentIndex && index < accentEnd;

        return (
          <span
            key={`${index}-${char}`}
            style={{
              display: 'inline-block',
              whiteSpace: char === ' ' ? 'pre' : 'normal',
              opacity,
              transform: `translate3d(0, ${translateY}px, 0)`,
              filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none',
              color: isAccented ? accentColor : undefined,
              willChange: 'transform, opacity, filter',
            }}
          >
            {char === ' ' ? '\u00A0' : char}
          </span>
        );
      })}
    </span>
  );
};
