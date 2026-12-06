// #55: the front-page hero states only what the recorded agent run shows.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HERO_DURATION, HERO_LABEL, HERO_STEPS } from '../src/HeroLoop';

const src = fs.readFileSync(path.resolve(__dirname, '../src/HeroLoop.tsx'), 'utf8');
const run = JSON.stringify(
  JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../mcp/evidence/agent-transcript-d65a7e4.json'), 'utf8')),
);

describe('HeroLoop', () => {
  it('is about 12 seconds with steps in order', () => {
    expect(HERO_DURATION).toBe(360);
    const starts = HERO_STEPS.map((s) => s.from);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });
  it('labels the animation as recorded local-fork evidence, not a live verification', () => {
    expect(HERO_LABEL).toMatch(/recorded local-fork evidence/);
    expect(HERO_LABEL).toMatch(/not a live verification/);
  });
  it('separates the simulated rejection from the executed swap (F1)', () => {
    expect(src).toContain('Rejected in simulation');
    expect(src).toContain('Roles: AllowanceExceeded');
    expect(src).toContain('Authorized in simulation');
  });
  it('uses the values of the recorded run', () => {
    expect(run).toContain('AllowanceExceeded');
    expect(run).toContain('"80000000000000000"');
    expect(run).toContain('"10000000000000000"');
    expect(run).toContain('0 -> 15485792');
    expect(run).toContain('50000000000000000 -> 40000000000000000');
  });
  it('avoids the banned wording', () => {
    const lower = src.toLowerCase();
    for (const banned of ['secure', 'guarantee', 'maximum loss', 'first of its kind']) expect(lower).not.toContain(banned);
  });
});
