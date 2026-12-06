/**
 * Renders one still per visual cue (or the frames given as arguments) into out/stills/, to check
 * every scene without a full render. Usage: npm run stills [-- 120 900 ...]
 */
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import fs from 'node:fs';
import path from 'node:path';
import { SEGMENTS } from '../src/script/segments';
import { cueFrame } from '../src/timing/timing';
import { SCRIPT_WORDS } from '../src/timing/words';

const browserExecutable = process.env.REMOTION_BROWSER ?? null;
const args = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));

const targets: { name: string; frame: number }[] = args.length
  ? args.map((f) => ({ name: `f${f}`, frame: f }))
  : SCRIPT_WORDS.flatMap((w) =>
      w.cues.map((c) => ({ name: `${SEGMENTS[w.segment].id}-${c}`, frame: cueFrame(SEGMENTS[w.segment].id, c) + 20 })),
    );

const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
const composition = await selectComposition({ serveUrl, id: 'BursarDemo', browserExecutable, chromiumOptions: { gl: 'angle' } });
fs.mkdirSync('out/stills', { recursive: true });
for (const t of targets) {
  const output = `out/stills/${String(t.frame).padStart(5, '0')}-${t.name}.jpg`;
  await renderStill({
    serveUrl,
    composition,
    frame: Math.min(t.frame, composition.durationInFrames - 1),
    output,
    imageFormat: 'jpeg',
    scale: 0.5,
    browserExecutable,
    chromiumOptions: { gl: 'angle' },
  });
  console.log(output);
}
