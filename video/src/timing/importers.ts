import type { TranscriptToken } from './types';

export type ReadResult = { tokens: TranscriptToken[]; format: string; mergeOnLeadingSpace: boolean };

/** The file `npm run sync` saves: tokens plus how to tokenize them, so a re-import is identical. */
export type SavedTranscript = {
  format: 'bursar-transcript';
  /** The format the tokens were first read from. */
  source: string;
  mergeOnLeadingSpace: boolean;
  audioFile: string | null;
  durationMs: number | null;
  tokens: TranscriptToken[];
};

export const saveTranscript = (
  read: ReadResult,
  audioFile: string | null,
  durationMs: number | null,
): SavedTranscript => ({
  format: 'bursar-transcript',
  source: read.format,
  mergeOnLeadingSpace: read.mergeOnLeadingSpace,
  audioFile,
  durationMs,
  tokens: read.tokens,
});

const check = (tokens: TranscriptToken[], format: string): TranscriptToken[] => {
  if (!tokens.length) throw new Error(`The transcript (${format}) has no timed words`);
  tokens.forEach((t, i) => {
    if (typeof t.text !== 'string') throw new Error(`Transcript word ${i} has no text`);
    if (!Number.isFinite(t.startMs) || !Number.isFinite(t.endMs)) {
      throw new Error(`Transcript word ${i} ("${t.text}") has a non-finite timestamp`);
    }
    if (t.startMs < 0 || t.endMs < t.startMs) {
      throw new Error(`Transcript word ${i} ("${t.text}") has invalid timing ${t.startMs}–${t.endMs} ms`);
    }
  });
  return tokens;
};

/**
 * Reads word-timed transcripts in the formats common tools produce, in milliseconds:
 * - the file `npm run sync` saves (`{ format: 'bursar-transcript', ... }`), keeping its tokenization
 * - Remotion `Caption[]` (whisper.cpp through `toCaptions`; a token without a leading space continues a word)
 * - `{ words: [{ word | text, start, end }] }` in seconds (OpenAI verbose_json, ElevenLabs Scribe)
 * - `{ segments: [{ words: [{ word, start, end }] }] }` in seconds (WhisperX, faster-whisper)
 * Throws on empty data and on missing, non-finite, negative or reversed timestamps.
 */
export const readTranscript = (json: unknown): ReadResult => {
  const asObj = (json ?? {}) as Record<string, unknown>;
  const fromMs = (arr: unknown[]): TranscriptToken[] =>
    arr.map((c) => {
      const x = (c ?? {}) as { text: string; startMs: number; endMs: number };
      return { text: x.text, startMs: x.startMs, endMs: x.endMs };
    });
  const fromSeconds = (arr: unknown[]): TranscriptToken[] =>
    arr
      .map((w) => (w ?? {}) as { word?: string; text?: string; start?: number; end?: number; type?: string })
      .filter((w) => (w.type ?? 'word') === 'word')
      .map((w) => ({
        text: String(w.word ?? w.text ?? ''),
        startMs: Math.round(Number(w.start) * 1000),
        endMs: Math.round(Number(w.end ?? w.start) * 1000),
      }));

  if (asObj.format === 'bursar-transcript' && Array.isArray(asObj.tokens)) {
    return {
      tokens: check(fromMs(asObj.tokens), 'saved'),
      format: String(asObj.source ?? 'saved'),
      mergeOnLeadingSpace: asObj.mergeOnLeadingSpace === true,
    };
  }
  if (Array.isArray(json) && json.length && typeof json[0] === 'object' && json[0] && 'startMs' in json[0]) {
    return { tokens: check(fromMs(json), 'remotion-captions'), format: 'remotion-captions', mergeOnLeadingSpace: true };
  }
  if (Array.isArray(asObj.captions)) {
    return { tokens: check(fromMs(asObj.captions), 'remotion-captions'), format: 'remotion-captions', mergeOnLeadingSpace: true };
  }
  if (Array.isArray(asObj.words)) {
    return { tokens: check(fromSeconds(asObj.words), 'words-seconds'), format: 'words-seconds', mergeOnLeadingSpace: false };
  }
  if (Array.isArray(asObj.segments)) {
    const words = (asObj.segments as { words?: unknown[] }[]).flatMap((s) => s?.words ?? []);
    return { tokens: check(fromSeconds(words), 'segments-words-seconds'), format: 'segments-words-seconds', mergeOnLeadingSpace: false };
  }
  throw new Error('Unrecognized transcript format: expected Caption[], { words: [...] } or { segments: [{ words }] }');
};
