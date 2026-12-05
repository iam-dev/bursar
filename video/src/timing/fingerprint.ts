import type { ScriptWord } from './words';

/** A cheap, stable fingerprint of the script's words (FNV-1a over the normalized words). */
export const fingerprint = (words: ScriptWord[]): string => {
  let h = 0x811c9dc5;
  const s = words.map((w) => w.norm).join(' ');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${words.length}-${h.toString(16)}`;
};
