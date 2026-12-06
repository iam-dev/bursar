// The hero's cue frames and end frame in the Test segment, absolute, for the current timing
// (placeholder or synced). Used by the sound effects and the submission check.
import { cueFrame, SEGMENT_WINDOWS } from '../timing/timing';
import { HERO_KEYS } from './heroTiming';

export const testHeroFrames = (): { cues: number[]; end: number } => ({
  cues: HERO_KEYS.map(([c]) => cueFrame('test', c)),
  end: SEGMENT_WINDOWS.find((w) => w.id === 'test')!.endFrame,
});
