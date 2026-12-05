import { wordWeight } from './placeholder';
import type { TranscriptToken, WordTime } from './types';
import { normalize, type ScriptWord } from './words';

export type AlignResult = {
  words: WordTime[];
  /** Script words matched to a transcript word (the rest are interpolated). */
  matched: number;
  /** Script words that were not heard as written; their timing is interpolated. */
  unmatchedScript: { index: number; text: string }[];
  /** Transcript words that are not in the script (ad-libs, misrecognitions). */
  extraTranscript: { text: string; startMs: number }[];
};

/**
 * whisper.cpp may split a word into several tokens; with `mergeOnLeadingSpace`, a token without a
 * leading space continues the previous word. Word lists from other tools are taken as they are.
 */
export const mergeTokens = (tokens: TranscriptToken[], mergeOnLeadingSpace: boolean): TranscriptToken[] => {
  const out: TranscriptToken[] = [];
  for (const t of tokens) {
    if (!t.text.trim()) continue;
    if (mergeOnLeadingSpace && out.length > 0 && !/^\s/.test(t.text)) {
      const prev = out[out.length - 1];
      prev.text += t.text;
      prev.endMs = Math.max(prev.endMs, t.endMs);
    } else {
      out.push({ ...t });
    }
  }
  // Split tokens that still contain several words (some tools return phrases).
  return out.flatMap((t) => {
    const parts = t.text.trim().split(/\s+/);
    if (parts.length === 1) return [{ ...t, text: parts[0] }];
    const span = (t.endMs - t.startMs) / parts.length;
    return parts.map((p, i) => ({ text: p, startMs: t.startMs + span * i, endMs: t.startMs + span * (i + 1) }));
  });
};

/**
 * Makes timing chronological in place: transcripts can overlap (one word starting before the
 * previous one ends, or out of order). Each word starts no earlier than the one before, ends no
 * earlier than it starts, and a word's end is cut at the next word's start.
 */
export const enforceOrder = (words: WordTime[]): void => {
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (k > 0) w.startMs = Math.max(w.startMs, words[k - 1].startMs);
    w.endMs = Math.max(w.endMs, w.startMs);
  }
  for (let k = 0; k + 1 < words.length; k++) {
    words[k].endMs = Math.max(words[k].startMs, Math.min(words[k].endMs, words[k + 1].startMs));
  }
};

const editDistance = (a: string, b: string): number => {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
};

const similarity = (a: string, b: string): number => {
  if (!a || !b) return 0;
  if (a === b) return 2;
  const d = editDistance(a, b);
  return d / Math.max(a.length, b.length) <= 0.25 ? 1 : 0;
};

/**
 * Aligns the script's words with a timed transcript (global alignment maximizing matches), takes
 * the timing of each matched word, and interpolates the words in between. The script text is kept:
 * the transcript only provides timing.
 */
export const alignTranscript = (
  script: ScriptWord[],
  raw: TranscriptToken[],
  mergeOnLeadingSpace = false,
): AlignResult => {
  const tokens = mergeTokens(raw, mergeOnLeadingSpace).map((t) => ({ ...t, norm: normalize(t.text) })).filter((t) => t.norm);
  const n = script.length;
  const m = tokens.length;
  const score: Float64Array[] = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const s = similarity(script[i - 1].norm, tokens[j - 1].norm);
      const diag = s > 0 ? score[i - 1][j - 1] + s : -Infinity;
      score[i][j] = Math.max(diag, score[i - 1][j], score[i][j - 1]);
    }
  }
  const match: number[] = new Array(n).fill(-1);
  const usedTokens = new Set<number>();
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const s = similarity(script[i - 1].norm, tokens[j - 1].norm);
    if (s > 0 && score[i][j] === score[i - 1][j - 1] + s) {
      match[i - 1] = j - 1;
      usedTokens.add(j - 1);
      i--;
      j--;
    } else if (score[i - 1][j] >= score[i][j - 1]) i--;
    else j--;
  }

  const words: WordTime[] = new Array(n);
  for (let k = 0; k < n; k++) {
    if (match[k] >= 0) words[k] = { startMs: tokens[match[k]].startMs, endMs: tokens[match[k]].endMs };
  }
  // Interpolate runs of unmatched words between their matched neighbours.
  let k = 0;
  while (k < n) {
    if (words[k]) {
      k++;
      continue;
    }
    const runStart = k;
    while (k < n && !words[k]) k++;
    const runEnd = k; // exclusive
    const run = script.slice(runStart, runEnd);
    const weights = run.map((w) => wordWeight(w.text));
    const total = weights.reduce((a, b) => a + b, 0);
    const before = runStart > 0 ? words[runStart - 1].endMs : null;
    const after = runEnd < n ? words[runEnd].startMs : null;
    const perWeight = 120; // ms per weight unit when one side is open
    let from: number;
    let to: number;
    if (before !== null && after !== null) {
      // Stay inside the gap between the neighbours; an overlapping or empty gap collapses to one
      // instant rather than running past the next matched word.
      from = before;
      to = Math.max(before, after);
    } else if (before !== null) {
      from = before;
      to = before + total * perWeight;
    } else if (after !== null) {
      to = after;
      from = Math.max(0, after - total * perWeight);
    } else {
      from = 0;
      to = total * perWeight;
    }
    let t = from;
    run.forEach((w, r) => {
      const span = ((to - from) * weights[r]) / total;
      words[w.index] = { startMs: Math.round(t), endMs: Math.round(t + span * 0.85) };
      t += span;
    });
  }

  enforceOrder(words);
  return {
    words,
    matched: match.filter((x) => x >= 0).length,
    unmatchedScript: script.filter((_, idx) => match[idx] < 0).map((w) => ({ index: w.index, text: w.text })),
    extraTranscript: tokens
      .map((t, idx) => ({ t, idx }))
      .filter(({ idx }) => !usedTokens.has(idx))
      .map(({ t }) => ({ text: t.text, startMs: Math.round(t.startMs) })),
  };
};
