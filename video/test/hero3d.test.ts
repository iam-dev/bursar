// #21.16: the hero follows the existing agent cues, and the evidence strip matches the recorded run.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { execRate, HERO_HOLD, MAX_EXEC_RATE, MIN_RESULT_S, resultSeconds } from '../src/hero3d/heroTiming';
import { testHeroFrames } from '../src/hero3d/testSegment';
import { AGENT_LINES, HERO_KEYS, heroTime, TRANSCRIPT_PATH } from '../src/scenes/TestScene';
import { cueFrame, DURATION_IN_FRAMES, FPS, TIMING_STATUS } from '../src/timing/timing';
import { MAX_MS, MIN_MS } from '../src/timing/validate';

const cues = HERO_KEYS.map(([c]) => cueFrame('test', c));
const { end } = testHeroFrames();

describe('hero in the Test segment', () => {
  it('reaches each approved scene time on its cue, in order', () => {
    HERO_KEYS.forEach(([, t], i) => expect(heroTime(cues[i], cues, FPS, end)).toBeCloseTo(t, 5));
    for (let i = 1; i < cues.length; i++) expect(cues[i]).toBeGreaterThan(cues[i - 1]);
  });
  it('never runs backwards and holds the result without the fade', () => {
    let prev = -1;
    for (let f = cues[0] - 30; f < cues[cues.length - 1] + 30 * FPS; f++) {
      const t = heroTime(f, cues, FPS, end);
      expect(t).toBeGreaterThanOrEqual(prev);
      expect(t).toBeLessThanOrEqual(HERO_HOLD);
      prev = t;
    }
    expect(heroTime(cues[cues.length - 1] + 60 * FPS, cues, FPS, cues[cues.length - 1] + 70 * FPS)).toBe(HERO_HOLD);
  });
  it('keeps the numerical result readable for at least 3 s (review P1), speeding the execution only as needed', () => {
    const swap = cues[cues.length - 1];
    const r = execRate(swap, end, FPS);
    expect(r).toBeGreaterThanOrEqual(1);
    expect(r).toBeLessThanOrEqual(MAX_EXEC_RATE);
    expect(resultSeconds(cues, FPS, end)).toBeGreaterThanOrEqual(MIN_RESULT_S - 1 / FPS);
    // With room to spare the execution plays in real time.
    expect(execRate(0, 30 * FPS, FPS)).toBe(1);
    expect(heroTime(FPS, [-400, -300, -200, -100, 0], FPS, 30 * FPS)).toBeCloseTo(13, 5);
  });
  it('length: exactly 3:49 with placeholder timing; 2:00 to 4:00 once narration is synced (review P3)', () => {
    if (TIMING_STATUS === 'synced') {
      expect(DURATION_IN_FRAMES / FPS).toBeGreaterThanOrEqual(MIN_MS / 1000);
      expect(DURATION_IN_FRAMES / FPS).toBeLessThanOrEqual(MAX_MS / 1000);
    } else expect(DURATION_IN_FRAMES / FPS).toBeCloseTo(229, 0);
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
