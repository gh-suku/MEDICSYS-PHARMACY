import React from 'react';
import { Lock } from 'lucide-react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND_FACTS } from '../assets/brandAssets.js';
import { videoTheme } from '../theme/videoTheme.js';

/**
 * Apple-style Studio Hardware Mockup (`desktop` | `mobile`)
 *
 * Features crisp titanium/aluminum hardware rims, realistic browser chrome /
 * Dynamic Island details, SSL URL bar, specular glass sweep, and soft
 * layered contact shadows on white backgrounds.
 */
export const DeviceMockup = ({
  variant = 'desktop',
  width = 1040,
  height = 640,
  startFrame = 0,
  floatAmplitude = 6,
  tiltDeg = 0,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterSpring = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: videoTheme.motion.springs.crisp,
  });

  const enterOpacity = interpolate(frame, [startFrame, startFrame + 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const riseY = interpolate(enterSpring, [0, 1], [48, 0]);
  const enterScale = interpolate(enterSpring, [0, 1], [0.93, 1]);
  const floatY = Math.sin((frame - startFrame) * 0.06) * floatAmplitude;

  const sheenX = interpolate(frame, [startFrame + 8, startFrame + 70], [-45, 135], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleInOut,
  });

  if (variant === 'mobile') {
    const outerRadius = 46;
    const bezel = 11;
    return (
      <div
        style={{
          width,
          height,
          borderRadius: outerRadius,
          padding: bezel,
          background: `linear-gradient(145deg, ${videoTheme.colors.titaniumLight} 0%, ${videoTheme.colors.titaniumMid} 50%, ${videoTheme.colors.titaniumLight} 100%)`,
          boxShadow: videoTheme.shadows.devicePhone,
          opacity: enterOpacity,
          transform: `translate3d(0, ${riseY + floatY}px, 0) scale(${enterScale}) rotate(${tiltDeg}deg)`,
          transformOrigin: 'center center',
          position: 'relative',
          willChange: 'transform, opacity',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: outerRadius - 8,
            backgroundColor: videoTheme.colors.bezelDark,
            padding: 5,
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: outerRadius - 12,
              backgroundColor: videoTheme.colors.background,
              overflow: 'hidden',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Status bar & Dynamic Island */}
            <div
              style={{
                height: 36,
                backgroundColor: videoTheme.colors.background,
                borderBottom: `1px solid ${videoTheme.colors.border}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingInline: 18,
                position: 'relative',
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: 11,
                  fontWeight: videoTheme.typography.weights.semibold,
                  color: videoTheme.colors.deepGreen,
                }}
              >
                9:41
              </span>
              <div
                style={{
                  width: 82,
                  height: 20,
                  borderRadius: 999,
                  backgroundColor: videoTheme.colors.bezelDark,
                }}
              />
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: 10,
                  fontWeight: videoTheme.typography.weights.semibold,
                  color: videoTheme.colors.emerald,
                }}
              >
                <Lock size={9} strokeWidth={2.5} />
                <span>HTTPS</span>
              </div>
            </div>

            <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
              {children}
            </div>

            {/* Bottom Safari URL pill */}
            <div
              style={{
                height: 34,
                backgroundColor: videoTheme.colors.backgroundSoft,
                borderTop: `1px solid ${videoTheme.colors.border}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                flexShrink: 0,
              }}
            >
              <Lock size={10} color={videoTheme.colors.emerald} strokeWidth={2.4} />
              <span
                style={{
                  fontFamily: videoTheme.typography.fontFamily,
                  fontSize: 11,
                  fontWeight: videoTheme.typography.weights.semibold,
                  color: videoTheme.colors.deepGreen,
                  letterSpacing: '-0.01em',
                }}
              >
                {BRAND_FACTS.websiteDomain}
              </span>
            </div>

            {/* Specular glass reflection */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: videoTheme.gradients.deviceGlassSheen,
                transform: `translateX(${sheenX}%)`,
                pointerEvents: 'none',
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  // Desktop Studio Browser Frame
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 26,
        padding: 10,
        background: `linear-gradient(155deg, ${videoTheme.colors.surface} 0%, ${videoTheme.colors.titaniumLight} 55%, ${videoTheme.colors.titaniumMid} 100%)`,
        boxShadow: videoTheme.shadows.deviceDesktop,
        opacity: enterOpacity,
        transform: `translate3d(0, ${riseY + floatY}px, 0) scale(${enterScale}) rotate(${tiltDeg}deg)`,
        transformOrigin: 'center center',
        position: 'relative',
        willChange: 'transform, opacity',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 18,
          overflow: 'hidden',
          backgroundColor: videoTheme.colors.background,
          border: `1px solid ${videoTheme.colors.border}`,
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
        }}
      >
        {/* Minimalist macOS-style browser bar */}
        <div
          style={{
            height: 44,
            backgroundColor: videoTheme.colors.backgroundSoft,
            borderBottom: `1px solid ${videoTheme.colors.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingInline: 18,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: 999,
                backgroundColor: videoTheme.colors.tomatoRed,
                opacity: 0.85,
              }}
            />
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: 999,
                backgroundColor: videoTheme.colors.softMint,
              }}
            />
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: 999,
                backgroundColor: videoTheme.colors.emerald,
                opacity: 0.85,
              }}
            />
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '5px 18px',
              borderRadius: 999,
              backgroundColor: videoTheme.colors.surface,
              border: `1px solid ${videoTheme.colors.border}`,
            }}
          >
            <Lock size={12} color={videoTheme.colors.emerald} strokeWidth={2.4} />
            <span
              style={{
                fontFamily: videoTheme.typography.fontFamily,
                fontSize: 13,
                fontWeight: videoTheme.typography.weights.semibold,
                color: videoTheme.colors.deepGreen,
                letterSpacing: '-0.01em',
              }}
            >
              {BRAND_FACTS.websiteUrl}
            </span>
          </div>

          <div style={{ width: 48 }} />
        </div>

        <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>{children}</div>

        {/* Specular glass reflection sweep */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: videoTheme.gradients.deviceGlassSheen,
            transform: `translateX(${sheenX}%)`,
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};
