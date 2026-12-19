import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { videoTheme } from '../theme/videoTheme.js';

/**
 * Word-by-word masked reveal with Apple spring/bezier rise and optical settle.
 */
export const WordRevealText = ({
  text,
  startFrame = 0,
  wordStep = videoTheme.motion.durations.wordStagger,
  wordDuration = 16,
  style = {},
  accentWords = [],
  accentColor = videoTheme.colors.emerald,
  align = 'center',
}) => {
  const frame = useCurrentFrame();
  const words = text.split(' ');
  const accentSet = new Set(accentWords.map((w) => w.toLowerCase()));

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent:
          align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
        columnGap: '0.28em',
        rowGap: '0.08em',
        fontFamily: videoTheme.typography.fontFamily,
        ...style,
      }}
    >
      {words.map((word, idx) => {
        const wStart = startFrame + idx * wordStep;
        const progress = interpolate(frame, [wStart, wStart + wordDuration], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: videoTheme.motion.appleOut,
        });
        const y = interpolate(progress, [0, 1], [115, 0]);
        const opacity = interpolate(progress, [0, 0.28, 1], [0, 0.85, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const blur = interpolate(progress, [0, 1], [6, 0]);
        const cleanWord = word.replace(/[^a-z0-9]/gi, '').toLowerCase();
        const isAccent = accentSet.has(cleanWord) || accentSet.has(word.toLowerCase());

        return (
          <span
            key={`${idx}-${word}`}
            style={{
              display: 'inline-block',
              overflow: 'hidden',
              paddingBottom: '0.08em',
              marginBottom: '-0.08em',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                transform: `translate3d(0, ${y}%, 0)`,
                opacity,
                filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none',
                color: isAccent ? accentColor : undefined,
                willChange: 'transform, opacity, filter',
              }}
            >
              {word}
            </span>
          </span>
        );
      })}
    </div>
  );
};

/**
 * Masked upward clip reveal for crisp Apple-style single lines and headlines.
 */
export const MaskedRevealText = ({
  children,
  startFrame = 0,
  duration = 18,
  style = {},
  containerStyle = {},
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [startFrame, startFrame + duration], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });
  const translateY = interpolate(progress, [0, 1], [108, 0]);
  const opacity = interpolate(progress, [0, 0.25, 1], [0, 0.9, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        overflow: 'hidden',
        paddingBlock: '0.06em',
        ...containerStyle,
      }}
    >
      <div
        style={{
          fontFamily: videoTheme.typography.fontFamily,
          transform: `translate3d(0, ${translateY}%, 0)`,
          opacity,
          willChange: 'transform, opacity',
          ...style,
        }}
      >
        {children}
      </div>
    </div>
  );
};

/**
 * Optical blur-to-focus reveal with subtle scale convergence.
 */
export const BlurFocusText = ({
  children,
  startFrame = 0,
  duration = 20,
  initialBlur = 14,
  initialScale = 1.05,
  risePx = 14,
  style = {},
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [startFrame, startFrame + duration], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });
  const blur = interpolate(progress, [0, 1], [initialBlur, 0]);
  const scale = interpolate(progress, [0, 1], [initialScale, 1]);
  const translateY = interpolate(progress, [0, 1], [risePx, 0]);
  const opacity = interpolate(progress, [0, 0.4, 1], [0, 0.85, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        fontFamily: videoTheme.typography.fontFamily,
        opacity,
        transform: `translate3d(0, ${translateY}px, 0) scale(${scale})`,
        filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none',
        willChange: 'transform, opacity, filter',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/**
 * Subtle upward motion + opacity reveal.
 */
export const RiseUpText = ({
  children,
  startFrame = 0,
  duration = 16,
  distance = 26,
  style = {},
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [startFrame, startFrame + duration], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });
  const y = interpolate(progress, [0, 1], [distance, 0]);

  return (
    <div
      style={{
        fontFamily: videoTheme.typography.fontFamily,
        opacity: progress,
        transform: `translate3d(0, ${y}px, 0)`,
        willChange: 'transform, opacity',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/**
 * Large keynote spring scale animation (built for monumental dates & numbers).
 */
export const ScaleHeroText = ({
  children,
  startFrame = 0,
  initialScale = 0.76,
  style = {},
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const springProgress = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: videoTheme.motion.springs.heroScale,
  });

  const opacity = interpolate(frame, [startFrame, startFrame + 10], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });
  const blur = interpolate(frame, [startFrame, startFrame + 14], [12, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });
  const scale = interpolate(springProgress, [0, 1], [initialScale, 1]);

  return (
    <div
      style={{
        fontFamily: videoTheme.typography.fontFamily,
        opacity,
        transform: `scale(${scale})`,
        filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none',
        transformOrigin: 'center center',
        willChange: 'transform, opacity, filter',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/**
 * Staggered line-by-line kinetic typography stack.
 */
export const LineByLineText = ({
  lines = [],
  startFrame = 0,
  lineStep = 7,
  lineDuration = 16,
  containerStyle = {},
  lineStyle = {},
}) => {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        ...containerStyle,
      }}
    >
      {lines.map((line, index) => (
        <MaskedRevealText
          key={index}
          startFrame={startFrame + index * lineStep}
          duration={lineDuration}
          style={lineStyle}
        >
          {line}
        </MaskedRevealText>
      ))}
    </div>
  );
};
