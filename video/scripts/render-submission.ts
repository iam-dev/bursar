/**
 * The submission render, with the checks a placeholder render skips (review of PR 53, F2 and F3):
 *
 *   npm run render:submission [-- <extra remotion render flags>]
 *   npm run render:submission:sfx            the same with the optional sound design (#21.19)
 *   npm run check:submission                 checks only, no render
 *
 * Before rendering: a recording is synced, the script has not changed since (no stale timing), the
 * narration file exists, the length is 2:00 to 4:00, word timing is chronological and every scene
 * starts after the one before. After rendering: the MP4 has an audio track and a length of 2:00 to
 * 4:00, and after two-pass loudness normalization -16 to -14 LUFS and at most -1 dBTP (#21.19).
 * Any failure exits non-zero. `npm run render` stays available for placeholder previews.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SEGMENTS } from '../src/script/segments';
import { MIN_RESULT_S, resultSeconds } from '../src/hero3d/heroTiming';
import { testHeroFrames } from '../src/hero3d/testSegment';
import { FPS } from '../src/timing/timing';
import { normalize } from './loudness';
import synced from '../src/timing/synced.json';
import type { Timing } from '../src/timing/types';
import { MAX_MS, MIN_MS, submissionErrors } from '../src/timing/validate';
import { SCRIPT_WORDS } from '../src/timing/words';

const ROOT = path.resolve(import.meta.dirname, '..');
const remotion = path.join(ROOT, 'node_modules/.bin/remotion');
const args = process.argv.slice(2);
const checkOnly = args.includes('--check-only');
const sfx = args.includes('--sfx');
const passthrough = args.filter((a) => a !== '--check-only' && a !== '--sfx');
// Narration-only and sound-enhanced exports are separate files; both are loudness-normalized.
const OUT = sfx ? 'out/bursar-demo-submission-sfx.mp4' : 'out/bursar-demo-submission.mp4';
const RAW = OUT.replace(/\.mp4$/, '.raw.mp4');

const fail = (title: string, errors: string[]): never => {
  console.error(`${title}:\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
};

const before = submissionErrors(synced as Timing, SCRIPT_WORDS, SEGMENTS, (f) => fs.existsSync(path.join(ROOT, 'public', f)));
// Review P1 (6 Dec): the hero's numerical result must stay readable for at least 3 s.
const hero = testHeroFrames();
const held = resultSeconds(hero.cues, FPS, hero.end);
if (held < MIN_RESULT_S - 1 / FPS) before.push(`the hero's result is readable for ${held.toFixed(1)} s, under ${MIN_RESULT_S} s: the narration after "swaps once" is too short`);
if (before.length) fail('Not ready for the submission render', before);
console.log('Submission checks passed: synced narration, current script, 2:00 to 4:00, ordered timing, valid scenes.');
if (checkOnly) process.exit(0);

execFileSync(remotion, ['render', 'src/index.ts', 'BursarDemo', RAW, '--gl=angle', `--props=${JSON.stringify({ sfx })}`, ...passthrough], { cwd: ROOT, stdio: 'inherit' });
const loud = normalize(ROOT, path.join(ROOT, RAW), path.join(ROOT, OUT));
if (loud.errors.length) fail(`${OUT} loudness`, loud.errors);
fs.rmSync(path.join(ROOT, RAW), { force: true });

const probe = JSON.parse(
  execFileSync(remotion, ['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', OUT], {
    cwd: ROOT,
    encoding: 'utf8',
  }),
) as { streams: { codec_type: string }[]; format: { duration: string } };
const after: string[] = [];
if (!probe.streams.some((s) => s.codec_type === 'audio')) after.push('the rendered MP4 has no audio track');
const ms = parseFloat(probe.format.duration) * 1000;
if (!(ms >= MIN_MS && ms <= MAX_MS)) after.push(`the rendered MP4 is ${(ms / 1000).toFixed(1)} s, outside 2:00 to 4:00`);
if (after.length) fail(`${OUT} does not meet the submission requirements`, after);
console.log(`${OUT}: audio track present, ${(ms / 1000).toFixed(1)} s, ${loud.I} LUFS, ${loud.TP} dBTP. Ready for review.`);
