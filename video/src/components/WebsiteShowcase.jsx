import React from 'react';
import { Img, interpolate, useCurrentFrame } from 'remotion';
import { videoTheme } from '../theme/videoTheme.js';

/**
 * Animated Real-Website UI Showcase
 *
 * Transitions across real captured screenshots of Medicsys Pharmacy
 * (Homepage Hero -> Services & Care -> Real Catalog Products) using a crisp
 * Apple-style opaque vertical scroll-wipe so text never ghosts over text.
 */
export const WebsiteShowcase = ({
  screens = [],
  totalFrames = 110,
  zoomStart = 1.0,
  zoomEnd = 1.055,
  panXStart = 0,
  panXEnd = -12,
}) => {
  const frame = useCurrentFrame();

  const scale = interpolate(frame, [0, totalFrames], [zoomStart, zoomEnd], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.cinematicEase,
  });

  const panX = interpolate(frame, [0, totalFrames], [panXStart, panXEnd], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.cinematicEase,
  });

  const count = Math.max(1, screens.length);
  const segmentLen = totalFrames / count;
  const wipeDuration = Math.min(8, segmentLen * 0.18);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: videoTheme.colors.background,
      }}
    >
      {screens.map((src, index) => {
        const segStart = index * segmentLen;
        let slideY = 0;
        let outgoingScale = 1;

        if (index > 0) {
          const wipeProgress = interpolate(
            frame,
            [segStart - wipeDuration * 0.5, segStart + wipeDuration * 0.5],
            [0, 1],
            {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
              easing: videoTheme.motion.appleOut,
            }
          );
          slideY = interpolate(wipeProgress, [0, 1], [102, 0]);
        }

        if (index < count - 1) {
          const nextStart = (index + 1) * segmentLen;
          const nextProgress = interpolate(
            frame,
            [nextStart - wipeDuration * 0.5, nextStart + wipeDuration * 0.5],
            [0, 1],
            {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
              easing: videoTheme.motion.appleOut,
            }
          );
          outgoingScale = interpolate(nextProgress, [0, 1], [1, 0.96]);
        }

        const gentleScrollY = interpolate(
          frame,
          [segStart, segStart + segmentLen],
          [0, -10],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: videoTheme.motion.cinematicEase,
          }
        );

        return (
          <div
            key={src}
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: videoTheme.colors.background,
              transform: `translate3d(0, ${slideY}%, 0)`,
              boxShadow: index > 0 ? '0 -18px 42px rgba(6, 75, 50, 0.14)' : 'none',
              zIndex: index + 1,
              overflow: 'hidden',
              willChange: 'transform',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                transform: `scale(${scale * outgoingScale}) translate3d(${panX}px, ${gentleScrollY}px, 0)`,
                transformOrigin: 'center top',
              }}
            >
              <Img
                src={src}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center top',
                  display: 'block',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
