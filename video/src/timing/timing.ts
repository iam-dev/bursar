import { SEGMENTS } from '../script/segments';
import { fingerprint } from './fingerprint';
import { placeholderTiming } from './placeholder';
import synced from './synced.json';
import type { Timing } from './types';
import { SCRIPT_WORDS } from './words';
import { msToFrame, segmentWindows, type SegmentWindow } from './windows';

export { FPS, msToFrame } from './windows';
export type { SegmentWindow } from './windows';

/**
 * placeholder: no recording synced yet. synced: aligned to the recording. stale: a recording was
 * synced, but the script changed since; placeholder timing is used WITHOUT the old audio (never a
 * mix of the two), and the submission render refuses to run (scripts/render-submission.ts).
 */
export type TimingStatus = 'placeholder' | 'synced' | 'stale';

export const resolveTiming = (s: Timing): { timing: Timing; status: TimingStatus; warning: string | null } => {
  if (s.source !== 'synced') return { timing: placeholderTiming(SEGMENTS, SCRIPT_WORDS), status: 'placeholder', warning: null };
  if (s.scriptFingerprint !== fingerprint(SCRIPT_WORDS) || s.words.length !== SCRIPT_WORDS.length) {
    return {
      timing: placeholderTiming(SEGMENTS, SCRIPT_WORDS),
      status: 'stale',
      warning:
        'The script changed after the last sync: placeholder timing without narration is shown. Run `npm run sync -- --words sync/transcript.json` to re-align.',
    };
  }
  return { timing: s, status: 'synced', warning: null };
};

const resolved = resolveTiming(synced as Timing);
export const TIMING: Timing = resolved.timing;
export const TIMING_STATUS: TimingStatus = resolved.status;
export const TIMING_WARNING = resolved.warning;

/** Scene windows follow the voice (see windows.ts); the same function the sync and submission checks use. */
export const SEGMENT_WINDOWS: SegmentWindow[] = segmentWindows(TIMING, SCRIPT_WORDS, SEGMENTS);

export const DURATION_IN_FRAMES = msToFrame(TIMING.durationMs);

/** Absolute frame at which the word carrying `cue` (in segment `segmentId`) starts. */
export const cueFrame = (segmentId: string, cue: string): number => {
  const s = SEGMENTS.findIndex((x) => x.id === segmentId);
  const w = SCRIPT_WORDS.find((x) => x.segment === s && x.cues.includes(cue));
  if (!w) throw new Error(`Unknown cue ${segmentId}:${cue}`);
  return msToFrame(TIMING.words[w.index].startMs);
};
