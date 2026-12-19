import React from 'react';
import { Composition } from 'remotion';
import { MediSysLaunchFilm } from './compositions/MediSysLaunchFilm.jsx';
import { VIDEO_SPECS } from './theme/videoTheme.js';

/**
 * Remotion Root Registry
 * Registers the 1920x1080 30fps 15-second launch film composition.
 */
export const RemotionRoot = () => {
  return (
    <Composition
      id={VIDEO_SPECS.id}
      component={MediSysLaunchFilm}
      durationInFrames={VIDEO_SPECS.durationInFrames}
      fps={VIDEO_SPECS.fps}
      width={VIDEO_SPECS.width}
      height={VIDEO_SPECS.height}
      defaultProps={{ enableAudio: true }}
    />
  );
};
