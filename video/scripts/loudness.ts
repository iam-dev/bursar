/**
 * #21.19: two-pass EBU R128 loudness normalization of a finished render (video stream copied).
 * Target -15 LUFS integrated, -1.5 dBTP; accepted result -16 to -14 LUFS and at most -1 dBTP,
 * measured again on the output. Uses Remotion's bundled ffmpeg.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';

export const TARGET = { I: -15, TP: -1.5, LRA: 11 };
export const ACCEPT = { minI: -16, maxI: -14, maxTP: -1 };

// loudnorm prints its report on stderr.
const ffmpeg = (root: string, args: string[]) => {
  const r = spawnSync(path.join(root, 'node_modules/.bin/remotion'), ['ffmpeg', '-hide_banner', '-nostats', ...args], { cwd: root, encoding: 'utf8' });
  return `${r.stdout ?? ''}${r.stderr ?? ''}`;
};
const lastJson = (s: string) => JSON.parse(s.slice(s.lastIndexOf('{'), s.lastIndexOf('}') + 1));

export const measure = (root: string, file: string): { I: number; TP: number } => {
  const m = lastJson(ffmpeg(root, ['-i', file, '-vn', '-af', `loudnorm=I=${TARGET.I}:TP=${TARGET.TP}:LRA=${TARGET.LRA}:print_format=json`, '-f', 'null', '-']));
  return { I: Number(m.input_i), TP: Number(m.input_tp) };
};

export const normalize = (root: string, input: string, output: string) => {
  const m = lastJson(ffmpeg(root, ['-i', input, '-vn', '-af', `loudnorm=I=${TARGET.I}:TP=${TARGET.TP}:LRA=${TARGET.LRA}:print_format=json`, '-f', 'null', '-']));
  const filter =
    `loudnorm=I=${TARGET.I}:TP=${TARGET.TP}:LRA=${TARGET.LRA}:measured_I=${m.input_i}:measured_TP=${m.input_tp}` +
    `:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`;
  execFileSync(path.join(root, 'node_modules/.bin/remotion'), ['ffmpeg', '-hide_banner', '-y', '-i', input, '-map', '0', '-c:v', 'copy', '-af', filter, '-c:a', 'aac', '-b:a', '256k', output], { cwd: root, stdio: 'ignore' });
  const r = measure(root, output);
  const errors: string[] = [];
  if (!(r.I >= ACCEPT.minI && r.I <= ACCEPT.maxI)) errors.push(`integrated loudness ${r.I} LUFS, outside ${ACCEPT.minI} to ${ACCEPT.maxI}`);
  if (!(r.TP <= ACCEPT.maxTP)) errors.push(`true peak ${r.TP} dBTP, above ${ACCEPT.maxTP}`);
  return { ...r, errors };
};
