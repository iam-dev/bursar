import type { Segment } from '../script/segments';
import { fingerprint } from './fingerprint';
import type { Timing, WordTime } from './types';
import type { ScriptWord } from './words';

/** How long the closing wordmark and tagline stay on screen after the last word (review: at least 3 s). */
export const TAGLINE_HOLD_MS = 4000;

/** Relative speaking weight of a word: longer words and pauses after punctuation take longer. */
export const wordWeight = (text: string): number => {
  let w = 1.2 + text.length * 0.18;
  if (/[.?!]$/.test(text)) w += 1.6;
  else if (/[:;]$/.test(text)) w += 1.0;
  else if (/,$/.test(text)) w += 0.6;
  return w;
};

/**
 * Placeholder timing until the builder's recording is synced: each segment's words are spread
 * over its planned window, weighted by length and punctuation.
 */
export const placeholderTiming = (segments: Segment[], words: ScriptWord[]): Timing => {
  const out: WordTime[] = new Array(words.length);
  segments.forEach((segment, s) => {
    const own = words.filter((w) => w.segment === s);
    const start = segment.plannedStart * 1000 + 400;
    const end = segment.plannedEnd * 1000 - 700;
    const weights = own.map((w) => wordWeight(w.text));
    const total = weights.reduce((a, b) => a + b, 0);
    let t = start;
    own.forEach((w, k) => {
      const span = ((end - start) * weights[k]) / total;
      // The word itself is spoken in the first part of its span; the rest is the pause after it.
      const speak = Math.min(span, 200 + w.text.length * 55);
      out[w.index] = { startMs: Math.round(t), endMs: Math.round(t + speak) };
      t += span;
    });
  });
  const last = segments[segments.length - 1];
  return {
    source: 'placeholder',
    audioFile: null,
    durationMs: last.plannedEnd * 1000 + TAGLINE_HOLD_MS,
    words: out,
    scriptFingerprint: fingerprint(words),
  };
};
