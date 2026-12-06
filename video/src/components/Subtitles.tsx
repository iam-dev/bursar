import React, { useMemo } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FONT } from '../brand';
import { TIMING } from '../timing/timing';
import { SCRIPT_WORDS, type ScriptWord } from '../timing/words';

/** Longest subtitle page, in words. Pages follow sentences; long sentences split into balanced pages. */
const MAX_WORDS = 9;
/** A page stays on screen at most this long after its last word, unless the next page starts first. */
const HOLD_MS = 900;
/** The highlight stays on a word until the next one starts, if the gap is shorter than this. */
const BRIDGE_MS = 450;

type Page = { words: ScriptWord[]; startMs: number; endMs: number };

export const buildPages = (): Page[] => {
  // Split into sentences (never across segments), then split long sentences into balanced lines.
  const sentences: ScriptWord[][] = [];
  let current: ScriptWord[] = [];
  SCRIPT_WORDS.forEach((w, i) => {
    current.push(w);
    const next = SCRIPT_WORDS[i + 1];
    if (!next || next.segment !== w.segment || /[.?!:]$/.test(w.text)) {
      sentences.push(current);
      current = [];
    }
  });
  const pages: Page[] = [];
  for (const sentence of sentences) {
    const chunks = Math.ceil(sentence.length / MAX_WORDS);
    const size = Math.ceil(sentence.length / chunks);
    for (let k = 0; k < sentence.length; k += size) {
      pages.push({ words: sentence.slice(k, k + size), startMs: 0, endMs: 0 });
    }
  }
  pages.forEach((p, k) => {
    const first = TIMING.words[p.words[0].index];
    const last = TIMING.words[p.words[p.words.length - 1].index];
    const nextStart = k + 1 < pages.length ? TIMING.words[pages[k + 1].words[0].index].startMs : Infinity;
    p.startMs = first.startMs - 120;
    p.endMs = Math.min(last.endMs + HOLD_MS, nextStart - 120);
  });
  return pages;
};

/** `narrow`: keep clear of the face circle in the bottom-right corner. */
export const Subtitles: React.FC<{ narrow?: boolean }> = ({ narrow = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (frame / fps) * 1000;
  const pages = useMemo(buildPages, []);
  const page = pages.find((p) => t >= p.startMs && t < p.endMs);
  if (!page) return null;

  const appear = interpolate(t, [page.startMs, page.startMs + 140], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 54, pointerEvents: 'none' }}>
      <div
        style={{
          maxWidth: narrow ? 1400 : 1580,
          padding: '16px 28px 18px',
          borderRadius: 16,
          background: 'rgba(7, 19, 33, 0.82)',
          boxShadow: '0 10px 40px rgba(0,0,0,0.35)',
          border: '1px solid rgba(127,178,234,0.18)',
          fontFamily: FONT.sans,
          fontSize: 46,
          fontWeight: 600,
          lineHeight: 1.32,
          letterSpacing: '-0.005em',
          textAlign: 'center',
          opacity: appear,
          transform: `translateY(${(1 - appear) * 10}px)`,
        }}
      >
        {page.words.map((w, k) => {
          const wt = TIMING.words[w.index];
          const nextWord = page.words[k + 1];
          const nextStart = nextWord ? TIMING.words[nextWord.index].startMs : wt.endMs;
          const activeEnd = nextStart - wt.endMs < BRIDGE_MS ? nextStart : wt.endMs;
          const active = t >= wt.startMs && t < activeEnd;
          const spoken = t >= wt.startMs;
          const pop = active ? interpolate(t, [wt.startMs, wt.startMs + 90], [0.9, 1], { extrapolateRight: 'clamp' }) : 1;
          return (
            <React.Fragment key={w.index}>
              {k > 0 ? ' ' : null}
              <span
                style={{
                  display: 'inline-block',
                  padding: '0 9px',
                  margin: '2px -3px',
                  borderRadius: 10,
                  background: active ? C.signal : 'transparent',
                  boxShadow: active ? '0 4px 18px rgba(37,99,166,0.55)' : 'none',
                  color: spoken ? '#FFFFFF' : 'rgba(232,238,244,0.5)',
                  transform: `scale(${pop})`,
                }}
              >
                {w.text}
              </span>
            </React.Fragment>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
