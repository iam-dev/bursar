import type { TranscriptToken } from './types';

/**
 * Reads word-timed transcripts in the formats common tools produce, in milliseconds:
 * - Remotion `Caption[]` (or `{ captions: Caption[] }`, as `npm run sync` saves it)
 * - `{ words: [{ word | text, start, end }] }` in seconds (OpenAI verbose_json, ElevenLabs Scribe)
 * - `{ segments: [{ words: [{ word, start, end }] }] }` in seconds (WhisperX, faster-whisper)
 */
export const readTranscript = (json: unknown): { tokens: TranscriptToken[]; format: string } => {
  const asObj = json as Record<string, unknown>;
  const fromCaptions = (arr: unknown[]): TranscriptToken[] =>
    arr.map((c) => {
      const x = c as { text: string; startMs: number; endMs: number };
      return { text: x.text, startMs: x.startMs, endMs: x.endMs };
    });
  const fromSeconds = (arr: unknown[]): TranscriptToken[] =>
    arr
      .map((w) => w as { word?: string; text?: string; start?: number; end?: number; type?: string })
      .filter((w) => (w.type ?? 'word') === 'word' && typeof w.start === 'number')
      .map((w) => ({
        text: String(w.word ?? w.text ?? ''),
        startMs: Math.round((w.start as number) * 1000),
        endMs: Math.round(((w.end ?? w.start) as number) * 1000),
      }));

  if (Array.isArray(json) && json.length && 'startMs' in (json[0] as object)) {
    return { tokens: fromCaptions(json), format: 'remotion-captions' };
  }
  if (Array.isArray(asObj?.captions)) return { tokens: fromCaptions(asObj.captions as unknown[]), format: 'remotion-captions' };
  if (Array.isArray(asObj?.words)) return { tokens: fromSeconds(asObj.words as unknown[]), format: 'words-seconds' };
  if (Array.isArray(asObj?.segments)) {
    const words = (asObj.segments as { words?: unknown[] }[]).flatMap((s) => s.words ?? []);
    return { tokens: fromSeconds(words), format: 'segments-words-seconds' };
  }
  throw new Error('Unrecognized transcript format: expected Caption[], { words: [...] } or { segments: [{ words }] }');
};
