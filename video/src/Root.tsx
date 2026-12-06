import React from 'react';
import { Composition } from 'remotion';
import './fonts';
import { BursarDemo } from './BursarDemo';
import { HERO_DURATION, HERO_FPS, HeroLoop } from './HeroLoop';
import { HERO3D_FPS, HERO3D_FRAMES, Hero3DClip, type Hero3DClipProps } from './hero3d/Hero3DClip';
import { DURATION_IN_FRAMES, FPS } from './timing/timing';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="BursarDemo"
      component={BursarDemo}
      durationInFrames={DURATION_IN_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
    />
    {/* #55: silent front-page loop, rendered to app/public/hero. */}
    <Composition id="HeroLoop" component={HeroLoop} durationInFrames={HERO_DURATION} fps={HERO_FPS} width={1280} height={720} />
    {/* #21: the #57 live hero as a clip; render at --scale=2 for 1920×1080. */}
    <Composition
      id="Hero3DClip"
      component={Hero3DClip}
      durationInFrames={HERO3D_FRAMES}
      fps={HERO3D_FPS}
      width={960}
      height={540}
      defaultProps={{ video: true, hold: false } satisfies Hero3DClipProps}
    />
  </>
);
