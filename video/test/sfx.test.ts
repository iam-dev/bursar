// #21.19: the optional sound design stays off by default, sits on existing cues and stays quiet.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEGMENT_WINDOWS } from '../src/timing/timing';
import { frameAt, MILESTONES } from '../src/hero3d/heroTiming';
import { testHeroFrames } from '../src/hero3d/testSegment';
import { SFX_GAIN_DB, SFX_NAMES, sfxFrames } from '../src/Sfx';
import { FPS } from '../src/timing/timing';
const SFX_CUES = SFX_NAMES.map((name) => ({ name }));

const root = resolve(__dirname, '..');

describe('sound design (#21.19)', () => {
  it('is off unless asked for: the composition defaults to sfx = false and the presenter passes false', () => {
    expect(readFileSync(resolve(root, 'src/BursarDemo.tsx'), 'utf8')).toContain('sfx = false');
    expect(readFileSync(resolve(root, 'presenter/main.tsx'), 'utf8')).toContain('narration: false, sfx: false');
  });
  it('plays each effect on the frame the hero reaches its visual milestone', () => {
    const { cues, end } = testHeroFrames();
    for (const s of sfxFrames()) expect(s.frame).toBe(frameAt(MILESTONES[s.name], cues, FPS, end));
  });
  it('plays five effects, in order, inside the Test segment', () => {
    const test = SEGMENT_WINDOWS.find((w) => w.id === 'test')!;
    const frames = sfxFrames().map((s) => s.frame);
    expect(SFX_CUES.map((s) => s.name)).toEqual(['proposal', 'rejection', 'authorization', 'execution', 'settlement']);
    for (let i = 1; i < frames.length; i++) expect(frames[i]).toBeGreaterThan(frames[i - 1]);
    for (const f of frames) expect(f >= test.startFrame && f < test.endFrame).toBe(true);
  });
  it('uses only the generated files, 48 kHz mono 16-bit, peaking at -12 dBFS, mixed at least 12 dB lower', () => {
    expect(readdirSync(resolve(root, 'public/sfx')).sort()).toEqual(SFX_CUES.map((s) => `${s.name}.wav`).sort());
    for (const { name } of SFX_CUES) {
      const b = readFileSync(resolve(root, `public/sfx/${name}.wav`));
      expect([b.readUInt32LE(24), b.readUInt16LE(22), b.readUInt16LE(34)]).toEqual([48000, 1, 16]);
      let peak = 0;
      for (let i = 44; i < b.length; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i)));
      expect(20 * Math.log10(peak / 32767)).toBeCloseTo(-12, 1);
    }
    expect(SFX_GAIN_DB).toBeLessThanOrEqual(-12);
  });
});
