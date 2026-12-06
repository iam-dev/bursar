import type { Segment } from '../script/segments';
import type { Timing } from './types';
import type { ScriptWord } from './words';

export const FPS = 30;

export const msToFrame = (ms: number): number => Math.round((ms / 1000) * FPS);

/** Lead-in before a segment's first word, so a scene is on screen before it is talked about. */
export const LEAD_MS = 350;

/** The shortest scene the render accepts: one second (review of PR 53, F15). */
export const MIN_SCENE_FRAMES = FPS;

export type SegmentWindow = { id: string; startFrame: number; endFrame: number };

/** Scene windows follow the voice: a segment starts just before its first word and lasts until the next one starts. */
export const segmentWindows = (t: Timing, words: ScriptWord[], segments: Segment[]): SegmentWindow[] => {
  const windows = segments.map((segment, s) => {
    const first = words.find((w) => w.segment === s);
    const at = first ? (t.words[first.index]?.startMs ?? NaN) : NaN;
    const start = s === 0 ? 0 : Math.max(0, at - LEAD_MS);
    return { id: segment.id, startFrame: msToFrame(start), endFrame: 0 };
  });
  windows.forEach((w, s) => {
    w.endFrame = s + 1 < windows.length ? windows[s + 1].startFrame : msToFrame(t.durationMs);
  });
  return windows;
};
