import { SEGMENTS } from '../src/script/segments';
import { cueFrame, DURATION_IN_FRAMES, SEGMENT_WINDOWS } from '../src/timing/timing';
import { SCRIPT_WORDS } from '../src/timing/words';

/** Frames to stop before a cue, so animations that start just ahead of their word are not cut. */
const PRE_ROLL = 12;

export type Step = {
  /** The player rests on this frame before the step is played. */
  stopFrame: number;
  segmentTitle: string;
  /** What to say while this step plays (from the speaker script). */
  say: string;
};

/**
 * One step per scene start and per visual cue in the speaker script. Clicking plays from a step's
 * stop to the next one, so each animation runs at normal speed and then waits for the presenter.
 */
export const buildSteps = (): Step[] => {
  const starts: { frame: number; wordIndex: number }[] = [];
  SEGMENTS.forEach((seg, s) => {
    const first = SCRIPT_WORDS.find((w) => w.segment === s)!;
    starts.push({ frame: s === 0 ? 0 : SEGMENT_WINDOWS[s].startFrame, wordIndex: first.index });
  });
  for (const w of SCRIPT_WORDS) {
    for (const c of w.cues) {
      starts.push({ frame: Math.max(0, cueFrame(SEGMENTS[w.segment].id, c) - PRE_ROLL), wordIndex: w.index });
    }
  }
  starts.sort((a, b) => a.wordIndex - b.wordIndex || a.frame - b.frame);
  // Merge a scene start and a cue on the scene's first word.
  const unique = starts.filter((s, i) => i === 0 || s.wordIndex !== starts[i - 1].wordIndex);
  return unique.map((s, i) => {
    const endWord = i + 1 < unique.length ? unique[i + 1].wordIndex : SCRIPT_WORDS.length;
    const words = SCRIPT_WORDS.slice(s.wordIndex, endWord);
    return {
      stopFrame: s.frame,
      segmentTitle: SEGMENTS[SCRIPT_WORDS[s.wordIndex].segment].title,
      say: words.map((w) => w.text).join(' '),
    };
  });
};

export const LAST_FRAME = DURATION_IN_FRAMES - 1;

/** The live demo comes after the Test section, before "Understand": the step that starts that section. */
export const liveDemoIndex = (steps: Step[]): number => {
  const i = steps.findIndex((s) => s.segmentTitle.startsWith('4.'));
  return i < 0 ? steps.length : i;
};
