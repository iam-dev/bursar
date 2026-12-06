/** Regression tests for the review of PR 53 (F1 to F5, F9). */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEGMENTS } from '../src/script/segments';
import { alignTranscript, enforceOrder } from '../src/timing/align';
import { fingerprint } from '../src/timing/fingerprint';
import { readTranscript, saveTranscript } from '../src/timing/importers';
import { placeholderTiming } from '../src/timing/placeholder';
import { resolveTiming } from '../src/timing/timing';
import type { Timing, TranscriptToken } from '../src/timing/types';
import { sceneErrors, submissionErrors, timingErrors } from '../src/timing/validate';
import { SCRIPT_WORDS } from '../src/timing/words';

const placeholder = placeholderTiming(SEGMENTS, SCRIPT_WORDS);
const fromPlaceholder = (scale = 1, shift = 500): TranscriptToken[] =>
  SCRIPT_WORDS.map((w, i) => ({
    text: w.text,
    startMs: shift + placeholder.words[i].startMs * scale,
    endMs: shift + placeholder.words[i].endMs * scale,
  }));
const ordered = (t: { startMs: number; endMs: number }[]) =>
  t.every((w, i) => w.endMs >= w.startMs && (i === 0 || w.startMs >= t[i - 1].startMs && t[i - 1].endMs <= w.startMs));

describe('F1: narration is independent of subtitles', () => {
  it('BursarDemo gates audio on `narration`, and the presenter passes narration: false', () => {
    const demo = fs.readFileSync(path.resolve(__dirname, '../src/BursarDemo.tsx'), 'utf8');
    expect(demo).toMatch(/narration && TIMING\.audioFile/);
    expect(demo).not.toMatch(/subtitles && TIMING\.audioFile/);
    const presenter = fs.readFileSync(path.resolve(__dirname, '../presenter/main.tsx'), 'utf8');
    expect(presenter).toMatch(/inputProps=\{\{ subtitles, narration: false(, sfx: false)?(, face: false)? \}\}/);
  });
});

describe('F3: stale sync never mixes placeholder timing with the old recording', () => {
  it('drops the audio and reports stale', () => {
    const stale: Timing = { ...placeholder, source: 'synced', audioFile: 'voice.wav', scriptFingerprint: 'old' };
    const r = resolveTiming(stale);
    expect(r.status).toBe('stale');
    expect(r.timing.audioFile).toBeNull();
    expect(r.warning).toMatch(/script changed/);
  });
});

describe('F4: interpolation stays inside the gap and timing is chronological', () => {
  it('densely spaced: many missing words in a 100 ms gap never pass the next matched word', () => {
    const tokens = fromPlaceholder().filter((_, i) => i < 10 || i > 40); // words 10..40 missing
    // Squeeze the gap: the word after the gap starts 100 ms after the word before it ends.
    tokens[10] = { ...tokens[10], startMs: tokens[9].endMs + 100, endMs: tokens[9].endMs + 300 };
    const r = alignTranscript(SCRIPT_WORDS, tokens);
    expect(ordered(r.words)).toBe(true);
    for (let k = 10; k <= 40; k++) expect(r.words[k].startMs).toBeLessThanOrEqual(r.words[41].startMs);
  });

  it('overlapping and out-of-order timestamps are made chronological', () => {
    const tokens = fromPlaceholder();
    tokens[20] = { ...tokens[20], startMs: tokens[18].startMs - 300 }; // starts before its predecessors
    tokens[30] = { ...tokens[30], endMs: tokens[33].endMs }; // runs over the next words
    const r = alignTranscript(SCRIPT_WORDS, tokens);
    expect(ordered(r.words)).toBe(true);
    expect(timingErrors({ ...placeholder, source: 'synced', words: r.words, durationMs: 1e9 }, SCRIPT_WORDS)).toEqual([]);
  });

  it('missing words around a scene transition keep scene order', () => {
    const firstOfEach = SEGMENTS.map((_, s) => SCRIPT_WORDS.find((w) => w.segment === s)!.index);
    const drop = new Set(firstOfEach.flatMap((i) => [i - 2, i - 1, i, i + 1]));
    const tokens = fromPlaceholder().filter((_, i) => !drop.has(i));
    const r = alignTranscript(SCRIPT_WORDS, tokens);
    expect(ordered(r.words)).toBe(true);
    expect(sceneErrors({ ...placeholder, words: r.words }, SCRIPT_WORDS, SEGMENTS)).toEqual([]);
  });

  it('F15: scene windows are checked in rendered frames, after lead-in and rounding', () => {
    const firstOfEach = SEGMENTS.map((_, s) => SCRIPT_WORDS.find((w) => w.segment === s)!.index);
    // Segment 3 starts 20 ms after segment 2: raw timestamps are in order, but the scene would be
    // 1 frame long once the lead-in and rounding apply.
    const words = placeholder.words.map((w) => ({ ...w }));
    const s2 = words[firstOfEach[2]].startMs;
    for (let i = firstOfEach[2]; i < firstOfEach[3]; i++) words[i] = { startMs: s2, endMs: s2 + 10 };
    words[firstOfEach[3]] = { startMs: s2 + 20, endMs: s2 + 30 };
    const t = { ...placeholder, words };
    expect(t.words[firstOfEach[3]].startMs).toBeGreaterThan(t.words[firstOfEach[2]].startMs);
    expect(sceneErrors(t, SCRIPT_WORDS, SEGMENTS).join('\n')).toMatch(/scene \w+ is \d+ frames long/);
    expect(sceneErrors(placeholder, SCRIPT_WORDS, SEGMENTS)).toEqual([]);
  });

  it('enforceOrder fixes a reversed pair', () => {
    const w = [
      { startMs: 1000, endMs: 1500 },
      { startMs: 900, endMs: 950 },
    ];
    enforceOrder(w);
    expect(w).toEqual([
      { startMs: 1000, endMs: 1000 },
      { startMs: 1000, endMs: 1000 },
    ]);
  });
});

describe('F5: a saved transcript re-imports with the same tokenization', () => {
  it('word transcript → save → re-import gives identical tokens and alignment', () => {
    const words = { words: SCRIPT_WORDS.map((w, i) => ({ word: w.text, start: (500 + placeholder.words[i].startMs) / 1000, end: (500 + placeholder.words[i].endMs) / 1000 })) };
    const first = readTranscript(words);
    expect(first.mergeOnLeadingSpace).toBe(false);
    const saved = JSON.parse(JSON.stringify(saveTranscript(first, 'voice.wav', 230000)));
    const again = readTranscript(saved);
    expect(again.tokens).toEqual(first.tokens);
    expect(again.mergeOnLeadingSpace).toBe(false);
    expect(again.format).toBe('words-seconds');
    expect(alignTranscript(SCRIPT_WORDS, again.tokens, again.mergeOnLeadingSpace)).toEqual(
      alignTranscript(SCRIPT_WORDS, first.tokens, first.mergeOnLeadingSpace),
    );
  });

  it('whisper.cpp captions keep leading-space merging after a round trip', () => {
    const caps = [
      { text: ' Zodi', startMs: 0, endMs: 100, timestampMs: null, confidence: null },
      { text: 'ac', startMs: 100, endMs: 200, timestampMs: null, confidence: null },
    ];
    const again = readTranscript(JSON.parse(JSON.stringify(saveTranscript(readTranscript(caps), null, null))));
    expect(again.mergeOnLeadingSpace).toBe(true);
  });
});

describe('F9: transcript input validation', () => {
  it('rejects empty data and invalid timestamps', () => {
    expect(() => readTranscript({ words: [] })).toThrow(/no timed words/);
    expect(() => readTranscript({ words: [{ word: 'a', start: 'x', end: 1 }] })).toThrow(/non-finite/);
    expect(() => readTranscript({ words: [{ word: 'a', start: 2, end: 1 }] })).toThrow(/invalid timing/);
    expect(() => readTranscript({ words: [{ word: 'a', start: -1, end: 1 }] })).toThrow(/invalid timing/);
    expect(() => readTranscript([{ text: 'a', startMs: NaN, endMs: 1 }])).toThrow(/non-finite/);
    expect(() => readTranscript({ nothing: true })).toThrow(/Unrecognized/);
  });
});

describe('F2: the submission gate', () => {
  const good: Timing = {
    ...placeholder,
    source: 'synced',
    audioFile: 'voice.wav',
    scriptFingerprint: fingerprint(SCRIPT_WORDS),
  };
  const yes = () => true;
  it('passes a synced, current, in-limits timing with its audio', () => {
    expect(submissionErrors(good, SCRIPT_WORDS, SEGMENTS, yes)).toEqual([]);
  });
  it('refuses placeholder, stale, silent, missing-audio and over-length timing', () => {
    expect(submissionErrors(placeholder, SCRIPT_WORDS, SEGMENTS, yes).join()).toMatch(/no recording is synced/);
    expect(submissionErrors({ ...good, scriptFingerprint: 'old' }, SCRIPT_WORDS, SEGMENTS, yes).join()).toMatch(/stale/);
    expect(submissionErrors({ ...good, audioFile: null }, SCRIPT_WORDS, SEGMENTS, yes).join()).toMatch(/no narration/);
    expect(submissionErrors(good, SCRIPT_WORDS, SEGMENTS, () => false).join()).toMatch(/missing/);
    expect(submissionErrors({ ...good, durationMs: 241000 }, SCRIPT_WORDS, SEGMENTS, yes).join()).toMatch(/outside 2:00 to 4:00/);
  });
});
