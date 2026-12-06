// #21.16: the hero follows the existing agent cues, and the evidence strip matches the recorded run.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HERO_HOLD } from '../src/hero3d/Hero3DShot';
import { AGENT_LINES, HERO_KEYS, heroTime, TRANSCRIPT_PATH } from '../src/scenes/TestScene';
import { cueFrame, DURATION_IN_FRAMES, FPS } from '../src/timing/timing';

const cues = HERO_KEYS.map(([c]) => cueFrame('test', c));

describe('hero in the Test segment', () => {
  it('reaches each approved scene time on its cue, in order', () => {
    HERO_KEYS.forEach(([, t], i) => expect(heroTime(cues[i], cues, FPS)).toBeCloseTo(t, 5));
    for (let i = 1; i < cues.length; i++) expect(cues[i]).toBeGreaterThan(cues[i - 1]);
  });
  it('never runs backwards, plays in real time after the swap and holds the result without the fade', () => {
    let prev = -1;
    for (let f = cues[0] - 30; f < cues[cues.length - 1] + 30 * FPS; f++) {
      const t = heroTime(f, cues, FPS);
      expect(t).toBeGreaterThanOrEqual(prev);
      expect(t).toBeLessThanOrEqual(HERO_HOLD);
      prev = t;
    }
    const swap = cues[cues.length - 1];
    expect(heroTime(swap + FPS, cues, FPS)).toBeCloseTo(13, 5);
    expect(heroTime(swap + 60 * FPS, cues, FPS)).toBe(HERO_HOLD);
  });
  it('keeps the video length at 3:49', () => {
    expect(DURATION_IN_FRAMES / FPS).toBeCloseTo(229, 0);
  });
});

describe('evidence strip', () => {
  const raw = readFileSync(resolve(__dirname, '../..', TRANSCRIPT_PATH), 'utf8');
  const t = JSON.parse(raw);
  const strip = AGENT_LINES.map((l) => l.text).join('\n');
  it('shows the execution block and the transaction hash of the recorded run', () => {
    const exec = t.steps.find((s: { observation?: { execution?: unknown } }) => s.observation?.execution).observation.execution;
    expect(strip).toContain(`block ${Number(exec.blockNumber).toLocaleString('en-US')}`);
    const hash: string = exec.txHash ?? exec.transactionHash ?? raw.match(/0x787e[0-9a-f]{60}/)![0];
    expect(strip).toContain(`tx ${hash.slice(0, 6)}…${hash.slice(-4)}`);
  });
  it('shows the decoded rejection and the authorization from the two simulations', () => {
    expect(raw).toContain('AllowanceExceeded');
    expect(raw).toContain('authorized-in-simulation');
    expect(strip).toContain('0.08 WETH · AllowanceExceeded');
    expect(strip).toContain('0.01 WETH · authorized in simulation');
  });
});
