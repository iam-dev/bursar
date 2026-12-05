import { SEGMENTS } from '../script/segments';
import { fingerprint } from './fingerprint';
import { placeholderTiming } from './placeholder';
import synced from './synced.json';
import type { Timing } from './types';
import { SCRIPT_WORDS } from './words';

export const FPS = 30;

const resolveTiming = (): { timing: Timing; warning: string | null } => {
  const s = synced as Timing;
  if (s.source !== 'synced') return { timing: placeholderTiming(SEGMENTS, SCRIPT_WORDS), warning: null };
  if (s.scriptFingerprint !== fingerprint(SCRIPT_WORDS) || s.words.length !== SCRIPT_WORDS.length) {
    return {
      timing: { ...placeholderTiming(SEGMENTS, SCRIPT_WORDS), audioFile: s.audioFile },
      warning:
        'The script changed after the last sync: run `npm run sync -- --words sync/transcript.json` to re-align.',
    };
  }
  return { timing: s, warning: null };
};

const resolved = resolveTiming();
export const TIMING: Timing = resolved.timing;
export const TIMING_WARNING = resolved.warning;

export const msToFrame = (ms: number): number => Math.round((ms / 1000) * FPS);

/** Lead-in before a segment's first word, so a scene is on screen before it is talked about. */
const LEAD_MS = 350;

export type SegmentWindow = { id: string; startFrame: number; endFrame: number };

/** Scene windows follow the voice: a segment starts just before its first word and lasts until the next one starts. */
export const SEGMENT_WINDOWS: SegmentWindow[] = SEGMENTS.map((segment, s) => {
  const first = SCRIPT_WORDS.find((w) => w.segment === s)!;
  const start = s === 0 ? 0 : Math.max(0, TIMING.words[first.index].startMs - LEAD_MS);
  return { id: segment.id, startFrame: msToFrame(start), endFrame: 0 };
});
SEGMENT_WINDOWS.forEach((w, s) => {
  w.endFrame = s + 1 < SEGMENT_WINDOWS.length ? SEGMENT_WINDOWS[s + 1].startFrame : msToFrame(TIMING.durationMs);
});

export const DURATION_IN_FRAMES = msToFrame(TIMING.durationMs);

/** Absolute frame at which the word carrying `cue` (in segment `segmentId`) starts. */
export const cueFrame = (segmentId: string, cue: string): number => {
  const s = SEGMENTS.findIndex((x) => x.id === segmentId);
  const w = SCRIPT_WORDS.find((x) => x.segment === s && x.cues.includes(cue));
  if (!w) throw new Error(`Unknown cue ${segmentId}:${cue}`);
  return msToFrame(TIMING.words[w.index].startMs);
};
