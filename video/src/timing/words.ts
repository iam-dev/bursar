import { SEGMENTS, type Segment } from '../script/segments';

/** One spoken word of the script, in order, with the cues attached to it. */
export type ScriptWord = {
  index: number;
  /** Text as shown in the subtitles (punctuation kept). */
  text: string;
  /** Normalized form used to align with a transcript. */
  norm: string;
  segment: number;
  cues: string[];
};

const CUE = /^\[\[([A-Za-z0-9_-]+)\]\]/;

/** Lowercase letters and digits only, so "Safe's," and "safes" or "0.05" and "005" compare equal. */
export const normalize = (word: string): string =>
  word.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]/g, '');

export const parseSegments = (segments: Segment[]): ScriptWord[] => {
  const words: ScriptWord[] = [];
  segments.forEach((segment, segmentIndex) => {
    for (const raw of segment.text.split(/\s+/).filter(Boolean)) {
      let rest = raw;
      const cues: string[] = [];
      let m: RegExpMatchArray | null;
      while ((m = rest.match(CUE))) {
        cues.push(m[1]);
        rest = rest.slice(m[0].length);
      }
      if (!rest) throw new Error(`Cue without a word in segment ${segment.id}: ${raw}`);
      words.push({ index: words.length, text: rest, norm: normalize(rest), segment: segmentIndex, cues });
    }
  });
  const seen = new Map<string, string>();
  for (const w of words) {
    for (const c of w.cues) {
      const key = `${segments[w.segment].id}:${c}`;
      if (seen.has(key)) throw new Error(`Duplicate cue ${key}`);
      seen.set(key, key);
    }
  }
  return words;
};

export const SCRIPT_WORDS = parseSegments(SEGMENTS);
