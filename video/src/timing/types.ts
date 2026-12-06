export type WordTime = { startMs: number; endMs: number };

/** A transcript token with its timing, from whisper.cpp or any other tool. */
export type TranscriptToken = { text: string; startMs: number; endMs: number };

export type Timing = {
  /** placeholder: from the planned timeline; synced: aligned to the builder's recording. */
  source: 'placeholder' | 'synced';
  /** File in public/ with the recorded voice, or null. */
  audioFile: string | null;
  /** File in public/ with the builder's camera (the same recording as the voice), shown as a small circle; null or absent: none. */
  faceFile?: string | null;
  durationMs: number;
  /** One entry per script word, in order. */
  words: WordTime[];
  /** Fingerprint of the script the words were aligned to. */
  scriptFingerprint: string;
};
