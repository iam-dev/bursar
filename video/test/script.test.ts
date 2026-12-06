import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEGMENTS } from '../src/script/segments';
import { SCRIPT_WORDS } from '../src/timing/words';

const clean = (t: string) => t.replace(/\[\[[A-Za-z0-9_-]+\]\]/g, '');
const spoken = SEGMENTS.map((s) => clean(s.text)).join(' ');

describe('speaker script', () => {
  it('follows the approved timeline: six segments, 0:00 to 3:30-ish, within 4:00', () => {
    expect(SEGMENTS.map((s) => s.scene)).toEqual(['problem', 'inspect', 'test', 'understand', 'change', 'close']);
    for (let i = 1; i < SEGMENTS.length; i++) expect(SEGMENTS[i].plannedStart).toBe(SEGMENTS[i - 1].plannedEnd);
    expect(SEGMENTS[SEGMENTS.length - 1].plannedEnd).toBeLessThanOrEqual(240);
    // About 150 words per minute must fit in 2 to 4 minutes.
    expect(SCRIPT_WORDS.length / 150).toBeGreaterThan(2);
    expect(SCRIPT_WORDS.length / 150).toBeLessThan(4);
  });

  it('never uses the banned wording (CLAUDE.md wording rules)', () => {
    const lower = spoken.toLowerCase();
    for (const banned of ['secure', 'guarantee', 'maximum loss', 'first of its kind']) {
      expect(lower).not.toContain(banned);
    }
    // "safe" only as the product name (capitalized "Safe"), never as a claim.
    expect(spoken).not.toMatch(/\bsafe\b/);
    expect(spoken).not.toMatch(/\bsafely\b|\bsafety\b/i);
  });

  it('carries the approved closing narration word for word (docs/decisions.md)', () => {
    const decisions = fs.readFileSync(path.resolve(__dirname, '../../docs/decisions.md'), 'utf8');
    const m = decisions.match(/Approved narration for the final 25 seconds:\s*"([^"]+)"/);
    expect(m).not.toBeNull();
    const approved = m![1].replace(/\s+/g, ' ').trim();
    const close = clean(SEGMENTS.find((s) => s.id === 'close')!.text).replace(/\s+/g, ' ').trim();
    expect(close.endsWith(approved)).toBe(true);
  });

  it('states the evidence boundaries said in the video', () => {
    expect(spoken).toContain('local fork');
    expect(spoken).toContain('not signed by the agent\'s key');
    expect(spoken).toContain('no language model');
  });

  it('SPEAKER-SCRIPT.md is up to date (run npm run script:md)', () => {
    const md = fs.readFileSync(path.resolve(__dirname, '../SPEAKER-SCRIPT.md'), 'utf8');
    for (const s of SEGMENTS) expect(md).toContain(clean(s.text));
  });
});
