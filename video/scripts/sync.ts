/**
 * Syncs the subtitles and every visual cue to the builder's recorded voice.
 *
 *   npm run sync -- --audio path/to/voice.wav            transcribe locally with whisper.cpp, then align
 *   npm run sync -- --words path/to/transcript.json      align an existing word-timed transcript
 *   npm run sync -- --words sync/transcript.json         re-align after editing the script (no re-transcription)
 *
 * Options: --model medium.en (whisper model), --offset-ms 0 (shift all words), --no-audio (subtitles
 * only; the voice is added in an editor instead), --no-face (do not show the camera circle).
 *
 * If the recording has a video track (a camera recording), the builder's face is shown from the same
 * file as a small circle, so picture and voice stay in sync.
 *
 * Writes src/timing/synced.json and sync/transcript.json, and copies the voice to public/ so the
 * render includes it. The script text stays as written; the transcript only provides timing.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SEGMENTS } from '../src/script/segments';
import { alignTranscript } from '../src/timing/align';
import { fingerprint } from '../src/timing/fingerprint';
import { readTranscript, saveTranscript, type ReadResult } from '../src/timing/importers';
import { sceneErrors, timingErrors } from '../src/timing/validate';
import { TAGLINE_HOLD_MS } from '../src/timing/placeholder';
import type { Timing } from '../src/timing/types';
import { SCRIPT_WORDS } from '../src/timing/words';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name: string) => args.includes(`--${name}`);

const remotionBin = path.join(ROOT, 'node_modules/.bin/remotion');
const ffprobeDurationMs = (file: string): number => {
  const out = execFileSync(remotionBin, ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  });
  return Math.round(parseFloat(out.trim()) * 1000);
};
const hasVideoTrack = (file: string): boolean => {
  const out = execFileSync(remotionBin, ['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  });
  return out.includes('video');
};

const transcribeAudio = async (audio: string, model: string): Promise<unknown> => {
  const { installWhisperCpp, downloadWhisperModel, transcribe, toCaptions } = await import('@remotion/install-whisper-cpp');
  const whisperPath = path.join(ROOT, '.whisper');
  const version = '1.5.5';
  await installWhisperCpp({ to: whisperPath, version });
  await downloadWhisperModel({ model: model as never, folder: whisperPath });
  const wav = path.join(ROOT, 'sync/voice-16k.wav');
  execFileSync(remotionBin, ['ffmpeg', '-y', '-i', audio, '-ar', '16000', '-ac', '1', wav], { stdio: 'inherit' });
  const out = await transcribe({
    inputPath: wav,
    whisperPath,
    whisperCppVersion: version,
    model: model as never,
    tokenLevelTimestamps: true,
    language: 'en',
  });
  return toCaptions({ whisperCppOutput: out }).captions;
};

const main = async () => {
  const audioArg = opt('audio');
  const wordsArg = opt('words');
  if (!audioArg && !wordsArg) {
    console.error('Usage: npm run sync -- --audio <voice file> | --words <transcript.json>');
    process.exit(1);
  }
  const offset = Number(opt('offset-ms') ?? 0);
  if (!Number.isFinite(offset)) throw new Error(`--offset-ms must be a number of milliseconds, got "${opt('offset-ms')}"`);
  if (audioArg && !fs.existsSync(audioArg)) throw new Error(`Audio file not found: ${audioArg}`);
  fs.mkdirSync(path.join(ROOT, 'sync'), { recursive: true });

  let read: ReadResult;
  let audioFile: string | null = null;
  let durationMs: number | null = null;

  if (wordsArg) {
    const raw = JSON.parse(fs.readFileSync(wordsArg, 'utf8'));
    read = readTranscript(raw);
    audioFile = raw?.audioFile ?? null;
    durationMs = Number.isFinite(raw?.durationMs) ? raw.durationMs : null;
    console.log(`Read ${read.tokens.length} timed words (${read.format}) from ${wordsArg}`);
  } else {
    read = readTranscript(await transcribeAudio(path.resolve(audioArg!), opt('model') ?? 'medium.en'));
  }

  if (audioArg && !flag('no-audio')) {
    const ext = path.extname(audioArg) || '.wav';
    audioFile = `voice${ext}`;
    fs.mkdirSync(path.join(ROOT, 'public'), { recursive: true });
    fs.copyFileSync(audioArg, path.join(ROOT, 'public', audioFile));
    durationMs = ffprobeDurationMs(audioArg);
  }
  if (flag('no-audio')) audioFile = null;

  // Keep the transcript with its tokenization, so `--words sync/transcript.json` re-aligns identically.
  const savedPath = path.join(ROOT, 'sync/transcript.json');
  if (!wordsArg || path.resolve(wordsArg) !== savedPath) {
    fs.writeFileSync(savedPath, JSON.stringify(saveTranscript(read, audioFile, durationMs), null, 1));
    console.log('Saved the transcript to sync/transcript.json (re-align later with --words sync/transcript.json)');
  }

  const shifted = read.tokens.map((t) => ({ ...t, startMs: t.startMs + offset, endMs: t.endMs + offset }));
  const result = alignTranscript(SCRIPT_WORDS, shifted, read.mergeOnLeadingSpace);
  const lastWordEnd = result.words[result.words.length - 1].endMs;
  const total = Math.max(durationMs ?? 0, lastWordEnd + TAGLINE_HOLD_MS);

  const publicAudio = audioFile ? path.join(ROOT, 'public', audioFile) : null;
  const faceFile = publicAudio && !flag('no-face') && fs.existsSync(publicAudio) && hasVideoTrack(publicAudio) ? audioFile : null;
  if (faceFile) console.log(`The recording has a camera track: the face circle is shown from public/${faceFile} (--no-face to leave it out).`);

  const timing: Timing = {
    source: 'synced',
    audioFile,
    faceFile,
    durationMs: total,
    words: result.words,
    scriptFingerprint: fingerprint(SCRIPT_WORDS),
  };
  const errors = [...timingErrors(timing, SCRIPT_WORDS), ...sceneErrors(timing, SCRIPT_WORDS, SEGMENTS)];
  if (errors.length) {
    console.error('Not saved: the aligned timing is invalid:\n  ' + errors.join('\n  '));
    process.exit(1);
  }
  const syncedPath = path.join(ROOT, 'src/timing/synced.json');
  fs.writeFileSync(syncedPath, JSON.stringify(timing) + '\n');
  // Local sync state references a git-ignored recording: keep git from staging it by accident.
  try {
    execFileSync('git', ['update-index', '--skip-worktree', syncedPath], { cwd: ROOT, stdio: 'ignore' });
    console.log('src/timing/synced.json is local state now (git skip-worktree); to commit it on purpose run:');
    console.log('  git update-index --no-skip-worktree video/src/timing/synced.json');
  } catch {
    console.log('Note: do not commit src/timing/synced.json unless the recording it references is committed too.');
  }

  // Report
  const pct = ((100 * result.matched) / SCRIPT_WORDS.length).toFixed(1);
  console.log(`\nAligned ${result.matched}/${SCRIPT_WORDS.length} script words (${pct}%)${result.matched < SCRIPT_WORDS.length ? '; the rest are interpolated' : ''}.`);
  if (result.unmatchedScript.length) {
    console.log(`Script words not heard as written (${result.unmatchedScript.length}):`);
    console.log('  ' + result.unmatchedScript.slice(0, 60).map((w) => w.text).join(' · '));
  }
  if (result.extraTranscript.length) {
    console.log(`Heard but not in the script (${result.extraTranscript.length}):`);
    console.log('  ' + result.extraTranscript.slice(0, 60).map((w) => `${w.text}@${(w.startMs / 1000).toFixed(1)}s`).join(' · '));
  }
  console.log('\nSegment starts (recorded vs planned):');
  SEGMENTS.forEach((s, i) => {
    const first = SCRIPT_WORDS.find((w) => w.segment === i)!;
    const at = result.words[first.index].startMs / 1000;
    console.log(`  ${s.title.padEnd(70)} ${at.toFixed(1).padStart(6)}s   (planned ${s.plannedStart}s)`);
  });
  const secs = total / 1000;
  console.log(`\nVideo length: ${Math.floor(secs / 60)}:${(secs % 60).toFixed(1).padStart(4, '0')} (${secs.toFixed(1)} s)`);
  if (secs > 240) console.log('WARNING: longer than 4:00, the maximum. Trim the recording; do not speed it up. `npm run render:submission` will refuse it.');
  if (secs < 120) console.log('WARNING: shorter than 2:00, the minimum. `npm run render:submission` will refuse it.');
  console.log('Wrote src/timing/synced.json. Preview with `npm run studio`, then `npm run render`.');
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
