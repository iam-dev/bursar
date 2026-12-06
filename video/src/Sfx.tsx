// #21.19/#21.20: optional sound design for the sound-enhanced export (off by default). Five generated
// effects (scripts/gen-sfx.ts) on the hero's visual milestones in the Test segment (review, 6 Dec); no music, no extra voice. Each file
// peaks at -12 dBFS and plays at SFX_GAIN_DB below that, so it stays well under the narration.
import React from 'react';
import { Audio, Sequence, staticFile } from 'remotion';
import { frameAt, MILESTONES } from './hero3d/heroTiming';
import { testHeroFrames } from './hero3d/testSegment';
import { FPS } from './timing/timing';

/** Effect level relative to the file (dB). With -12 dBFS files, effects peak near -26 dBFS before loudness normalization. */
export const SFX_GAIN_DB = -14;

/** The effects, in order. Each starts on the frame the hero reaches its visual milestone (heroTiming.ts). */
export const SFX_NAMES = ['proposal', 'rejection', 'authorization', 'execution', 'settlement'] as const;

export const sfxFrames = () => {
  const { cues, end } = testHeroFrames();
  return SFX_NAMES.map((name) => ({ name, frame: frameAt(MILESTONES[name], cues, FPS, end) }));
};

export const Sfx: React.FC = () => (
  <>
    {sfxFrames().map((s) => (
      <Sequence key={s.name} from={s.frame} durationInFrames={2 * FPS} name={`sfx: ${s.name}`}>
        <Audio src={staticFile(`sfx/${s.name}.wav`)} volume={10 ** (SFX_GAIN_DB / 20)} />
      </Sequence>
    ))}
  </>
);
