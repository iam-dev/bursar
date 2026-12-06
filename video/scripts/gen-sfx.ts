/**
 * #21.19: procedurally generated sound effects for the optional sound-enhanced export. No samples,
 * no third-party audio, so no licence applies: every file is synthesised here from sine, triangle
 * and seeded noise. Deterministic: running it again writes identical bytes.
 *
 *   npm run sfx   -> public/sfx/{proposal,rejection,authorization,execution,settlement}.wav
 *
 * 48 kHz, mono, 16-bit PCM, peak -12 dBFS. Levels in the mix are set in src/Sfx.tsx.
 */
import fs from 'node:fs';
import path from 'node:path';

const RATE = 48000;
const PEAK = 10 ** (-12 / 20);
const TAU = Math.PI * 2;

type Voice = (t: number) => number;
const env = (t: number, attack: number, decay: number) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));
const sine = (f: number): Voice => (t) => Math.sin(TAU * f * t);
const tri = (f: number): Voice => (t) => (2 / Math.PI) * Math.asin(Math.sin(TAU * f * t));
let seed = 0x5eed;
const noise = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;

const render = (seconds: number, fn: (t: number) => number): Float64Array => {
  const out = new Float64Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = fn(i / RATE);
  // 5 ms fade-out so no file ends on a click.
  const fade = Math.round(0.005 * RATE);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
};

const SOUNDS: Record<string, Float64Array> = {
  // A soft, neutral two-note blip: something is proposed.
  proposal: render(0.32, (t) => env(t, 0.006, 0.07) * sine(880)(t) * 0.6 + env(Math.max(0, t - 0.09), 0.006, 0.08) * (t > 0.09 ? sine(1175)(t) : 0) * 0.5),
  // A low, muted descending pair: declined, calmly (no alarm).
  rejection: render(0.5, (t) => env(t, 0.008, 0.12) * tri(220)(t) * 0.7 + env(Math.max(0, t - 0.12), 0.008, 0.14) * (t > 0.12 ? tri(165)(t) : 0) * 0.7),
  // A rising fifth: authorized in simulation.
  authorization: render(0.55, (t) => env(t, 0.006, 0.11) * sine(659)(t) * 0.5 + env(Math.max(0, t - 0.1), 0.006, 0.16) * (t > 0.1 ? sine(988)(t) : 0) * 0.5),
  // A short filtered-noise swell with a soft click: the transaction moves.
  execution: (() => {
    let lp = 0;
    return render(0.7, (t) => {
      lp += 0.06 * (noise() - lp);
      const swell = Math.sin(Math.PI * Math.min(1, t / 0.6)) ** 2;
      const click = t < 0.012 ? Math.sin(TAU * 1600 * t) * (1 - t / 0.012) : 0;
      return lp * swell * 2.2 + click * 0.4;
    });
  })(),
  // A warm major chord with a slow decay: settled.
  settlement: render(1.4, (t) => env(t, 0.01, 0.45) * (sine(523.25)(t) + sine(659.25)(t) * 0.8 + sine(783.99)(t) * 0.7 + sine(1046.5)(t) * 0.25) / 2.75),
};

const wav = (x: Float64Array): Buffer => {
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const data = Buffer.alloc(x.length * 2);
  x.forEach((v, i) => data.writeInt16LE(Math.round((v / peak) * PEAK * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
};

const dir = path.resolve(import.meta.dirname, '../public/sfx');
fs.mkdirSync(dir, { recursive: true });
for (const [name, x] of Object.entries(SOUNDS)) {
  fs.writeFileSync(path.join(dir, `${name}.wav`), wav(x));
  console.log(`public/sfx/${name}.wav  ${(x.length / RATE).toFixed(2)} s`);
}
