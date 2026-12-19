import React from 'react';
import { AbsoluteFill, Audio, Sequence } from 'remotion';
import { VIDEO_AUDIO } from '../assets/brandAssets.js';
import { DigitalProductReveal } from '../scenes/DigitalProductReveal.jsx';
import { FinalBrandScene } from '../scenes/FinalBrandScene.jsx';
import { LaunchDateReveal } from '../scenes/LaunchDateReveal.jsx';
import { OpeningScene } from '../scenes/OpeningScene.jsx';
import { PhysicalStoreReveal } from '../scenes/PhysicalStoreReveal.jsx';
import { SCENE_TIMING, videoTheme } from '../theme/videoTheme.js';

/**
 * MediSysLaunchFilm — Main 15-Second (450 Frames @ 30 FPS) Composition
 *
 * Sequences all 5 Apple-inspired product launch scenes seamlessly over a
 * pristine pure-white studio backdrop with synchronized cinematic sound design.
 */
export const MediSysLaunchFilm = ({ enableAudio = true }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: videoTheme.colors.background }}>
      {enableAudio && <Audio src={VIDEO_AUDIO.launchScore} volume={1} />}

      <Sequence
        name="Scene 01 — The Opening"
        from={SCENE_TIMING.opening.startFrame}
        durationInFrames={SCENE_TIMING.opening.durationInFrames}
      >
        <OpeningScene />
      </Sequence>

      <Sequence
        name="Scene 02 — Digital Product Reveal"
        from={SCENE_TIMING.digitalReveal.startFrame}
        durationInFrames={SCENE_TIMING.digitalReveal.durationInFrames}
      >
        <DigitalProductReveal />
      </Sequence>

      <Sequence
        name="Scene 03 — Physical Pharmacy & Clinic Reveal"
        from={SCENE_TIMING.physicalStore.startFrame}
        durationInFrames={SCENE_TIMING.physicalStore.durationInFrames}
      >
        <PhysicalStoreReveal />
      </Sequence>

      <Sequence
        name="Scene 04 — Grand Launch Announcement"
        from={SCENE_TIMING.launchDate.startFrame}
        durationInFrames={SCENE_TIMING.launchDate.durationInFrames}
      >
        <LaunchDateReveal />
      </Sequence>

      <Sequence
        name="Scene 05 — Final Brand Signature"
        from={SCENE_TIMING.finalBrand.startFrame}
        durationInFrames={SCENE_TIMING.finalBrand.durationInFrames}
      >
        <FinalBrandScene />
      </Sequence>
    </AbsoluteFill>
  );
};
