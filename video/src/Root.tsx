import React from 'react';
import { Composition } from 'remotion';
import './fonts';
import { BursarDemo } from './BursarDemo';
import { DURATION_IN_FRAMES, FPS } from './timing/timing';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="BursarDemo"
    component={BursarDemo}
    durationInFrames={DURATION_IN_FRAMES}
    fps={FPS}
    width={1920}
    height={1080}
  />
);
