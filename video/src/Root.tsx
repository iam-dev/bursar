import React from 'react';
import { Composition } from 'remotion';
import './fonts';
import { BursarDemo } from './BursarDemo';
import { HERO_DURATION, HERO_FPS, HeroLoop } from './HeroLoop';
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
  </>
);
