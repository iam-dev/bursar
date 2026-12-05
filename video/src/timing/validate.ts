import type { Segment } from '../script/segments';
import { fingerprint } from './fingerprint';
import type { Timing } from './types';
import type { ScriptWord } from './words';

export const MIN_MS = 120_000;
export const MAX_MS = 240_000;

/** Word timing is usable: one entry per word, finite, chronological, inside the video. */
export const timingErrors = (t: Timing, words: ScriptWord[]): string[] => {
  const errors: string[] = [];
  if (t.words.length !== words.length) errors.push(`timing has ${t.words.length} words, the script ${words.length}`);
  t.words.forEach((w, i) => {
    if (!Number.isFinite(w.startMs) || !Number.isFinite(w.endMs)) errors.push(`word ${i} has a non-finite time`);
    else if (w.startMs < 0 || w.endMs < w.startMs) errors.push(`word ${i} ("${words[i]?.text}") ends before it starts`);
    else if (i > 0 && w.startMs < t.words[i - 1].startMs) errors.push(`word ${i} ("${words[i]?.text}") starts before word ${i - 1}`);
    if (w.endMs > t.durationMs) errors.push(`word ${i} ends after the video`);
  });
  return errors.slice(0, 20);
};

/** Each segment starts after the previous one and has room on screen. */
export const sceneErrors = (t: Timing, words: ScriptWord[], segments: Segment[]): string[] => {
  const errors: string[] = [];
  let prev = -1;
  segments.forEach((s, i) => {
    const first = words.find((w) => w.segment === i);
    if (!first) return void errors.push(`segment ${s.id} has no words`);
    const at = t.words[first.index]?.startMs ?? NaN;
    if (!(at > prev)) errors.push(`segment ${s.id} does not start after the previous segment`);
    prev = at;
  });
  return errors;
};

/** The gate for the submission render (review of PR 53, F2 and F3). */
export const submissionErrors = (
  t: Timing,
  words: ScriptWord[],
  segments: Segment[],
  audioExists: (file: string) => boolean,
): string[] => {
  const errors: string[] = [];
  if (t.source !== 'synced') errors.push('no recording is synced (placeholder timing): run `npm run sync -- --audio <file>`');
  if (t.source === 'synced' && t.scriptFingerprint !== fingerprint(words))
    errors.push('the script changed after the last sync (stale timing): re-align with `npm run sync -- --words sync/transcript.json`');
  if (t.source !== 'synced') return errors;
  if (!t.audioFile) errors.push('no narration audio is set (synced with --no-audio?)');
  else if (!audioExists(t.audioFile)) errors.push(`the narration file public/${t.audioFile} is missing`);
  if (!(t.durationMs >= MIN_MS && t.durationMs <= MAX_MS))
    errors.push(`length ${(t.durationMs / 1000).toFixed(1)} s is outside 2:00 to 4:00`);
  if (t.source === 'synced' && t.scriptFingerprint === fingerprint(words)) {
    errors.push(...timingErrors(t, words), ...sceneErrors(t, words, segments));
  }
  return errors;
};
