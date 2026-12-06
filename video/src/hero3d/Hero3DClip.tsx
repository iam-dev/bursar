// #21.15: the hero as a stand-alone 20-second clip (npm run render:hero3d, render:hero3d:video).
// 960×540 at --scale=2 gives a 1920×1080 file with the renderer at pixel ratio 2, as on the page.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Hero3DShot } from './Hero3DShot';
import { HERO_HOLD, HERO_LOOP } from './heroTiming';

export const HERO3D_FPS = 30;
export const HERO3D_FRAMES = HERO_LOOP * HERO3D_FPS;

export type Hero3DClipProps = { video: boolean; hold: boolean };

export const Hero3DClip: React.FC<Hero3DClipProps> = ({ video, hold }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  return (
    <AbsoluteFill style={{ background: '#071321' }}>
      <Hero3DShot t={hold ? Math.min(t, HERO_HOLD) : t} width={width} height={height} video={video} disclosure={video} />
    </AbsoluteFill>
  );
};
