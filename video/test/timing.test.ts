import { describe, expect, it } from 'vitest';
import { SEGMENTS } from '../src/script/segments';
import { alignTranscript } from '../src/timing/align';
import { readTranscript } from '../src/timing/importers';
import { placeholderTiming } from '../src/timing/placeholder';
import type { TranscriptToken } from '../src/timing/types';
import { SCRIPT_WORDS } from '../src/timing/words';

const placeholder = placeholderTiming(SEGMENTS, SCRIPT_WORDS);

describe('placeholder timing', () => {
  it('times every word, in order, inside its segment window', () => {
    expect(placeholder.words).toHaveLength(SCRIPT_WORDS.length);
    SCRIPT_WORDS.forEach((w, i) => {
      const t = placeholder.words[i];
      const s = SEGMENTS[w.segment];
      expect(t.startMs).toBeGreaterThanOrEqual(s.plannedStart * 1000);
      expect(t.endMs).toBeLessThanOrEqual(s.plannedEnd * 1000);
      if (i > 0) expect(t.startMs).toBeGreaterThan(placeholder.words[i - 1].startMs);
    });
  });
});

describe('alignment to a recording', () => {
  // A synthetic "recording": the script spoken 7% slower with a 1.2 s lead-in, with misheard,
  // missing, split and extra words, as a real transcript has.
  const truth = placeholder.words.map((w) => ({ startMs: 1200 + w.startMs * 1.07, endMs: 1200 + w.endMs * 1.07 }));
  const tokens: TranscriptToken[] = [];
  SCRIPT_WORDS.forEach((w, i) => {
    const t = truth[i];
    if (i % 41 === 5) return; // missing
    if (w.text.startsWith('0.')) {
      // "0.05" heard as words
      tokens.push({ text: ' zero', startMs: t.startMs, endMs: t.startMs + 100 });
      tokens.push({ text: ' point', startMs: t.startMs + 100, endMs: t.startMs + 200 });
      return;
    }
    if (w.text.startsWith('Zodiac')) {
      tokens.push({ text: ' Zodi', startMs: t.startMs, endMs: (t.startMs + t.endMs) / 2 });
      tokens.push({ text: 'ac', startMs: (t.startMs + t.endMs) / 2, endMs: t.endMs });
      return;
    }
    tokens.push({ text: ' ' + (i % 53 === 7 ? 'umm' : w.text), startMs: t.startMs, endMs: t.endMs });
    if (i % 97 === 11) tokens.push({ text: ' so', startMs: t.endMs, endMs: t.endMs + 80 });
  });

  const r = alignTranscript(SCRIPT_WORDS, tokens, true);

  it('matches almost every word and keeps the timing of matched words', () => {
    expect(r.matched / SCRIPT_WORDS.length).toBeGreaterThan(0.9);
    const zodiac = SCRIPT_WORDS.find((w) => w.text.startsWith('Zodiac'))!;
    expect(r.words[zodiac.index].startMs).toBeCloseTo(truth[zodiac.index].startMs, 0);
  });

  it('interpolates unmatched words close to where they were said, in order', () => {
    for (let i = 0; i < SCRIPT_WORDS.length; i++) {
      expect(Math.abs(r.words[i].startMs - truth[i].startMs)).toBeLessThan(1500);
      if (i > 0) expect(r.words[i].startMs).toBeGreaterThanOrEqual(r.words[i - 1].startMs);
    }
  });

  it('reports extra words', () => {
    expect(r.extraTranscript.map((w) => w.text)).toContain('so');
  });
});

describe('transcript importers', () => {
  it('reads OpenAI/ElevenLabs style words in seconds', () => {
    const { tokens } = readTranscript({
      words: [
        { text: 'Hi', start: 0.5, end: 0.7, type: 'word' },
        { text: ' ', start: 0.7, end: 0.72, type: 'spacing' },
        { word: 'there', start: 0.8, end: 1.0 },
      ],
    });
    expect(tokens).toEqual([
      { text: 'Hi', startMs: 500, endMs: 700 },
      { text: 'there', startMs: 800, endMs: 1000 },
    ]);
  });
  it('reads WhisperX segments and Remotion captions', () => {
    expect(readTranscript({ segments: [{ words: [{ word: 'a', start: 1, end: 2 }] }] }).tokens).toHaveLength(1);
    expect(readTranscript([{ text: ' a', startMs: 1, endMs: 2, timestampMs: null, confidence: null }]).format).toBe(
      'remotion-captions',
    );
  });
});
