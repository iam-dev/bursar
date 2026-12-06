// #21.19: optional sound design for the sound-enhanced export (off by default). Five generated
// effects (scripts/gen-sfx.ts) on the existing Test-segment cues; no music, no extra voice. Each file
// peaks at -12 dBFS and plays at SFX_GAIN_DB below that, so it stays well under the narration.
import React from 'react';
import { Audio, Sequence, staticFile } from 'remotion';
import { cueFrame, FPS } from './timing/timing';

/** Effect level relative to the file (dB). With -12 dBFS files, effects peak near -26 dBFS before loudness normalization. */
export const SFX_GAIN_DB = -14;

/** Effect, cue in the Test segment, offset in frames. Settlement follows the hero's USDC arrival (scene 15 s, 3 s after `swap`). */
export const SFX_CUES: readonly { name: string; cue: string; offset: number }[] = [
  { name: 'proposal', cue: 'plan', offset: 0 },
  { name: 'rejection', cue: 'rejected', offset: 0 },
  { name: 'authorization', cue: 'revised', offset: 12 },
  { name: 'execution', cue: 'swap', offset: 0 },
  { name: 'settlement', cue: 'swap', offset: 3 * FPS },
];

export const sfxFrames = () => SFX_CUES.map((s) => ({ ...s, frame: cueFrame('test', s.cue) + s.offset }));

export const Sfx: React.FC = () => (
  <>
    {sfxFrames().map((s) => (
      <Sequence key={s.name} from={s.frame} durationInFrames={2 * FPS} name={`sfx: ${s.name}`}>
        <Audio src={staticFile(`sfx/${s.name}.wav`)} volume={10 ** (SFX_GAIN_DB / 20)} />
      </Sequence>
    ))}
  </>
);
