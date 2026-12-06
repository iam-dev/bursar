// #55: silent hero loop for the app's front page. Every value comes from the recorded agent run
// mcp/evidence/agent-transcript-d65a7e4.json (local fork of Base, upstream block 65,890,000).
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FONT } from './brand';

export const HERO_FPS = 30;
export const HERO_DURATION = 12 * HERO_FPS;

/** The hero's steps, in order (frames at 30 fps). */
export const HERO_STEPS = [
  { from: 0, text: 'The agent holds a role: authorized input 0.05 WETH' },
  { from: 60, text: 'It proposes 0.08 WETH. Bursar simulates it first' },
  { from: 120, text: 'It revises to 0.01 WETH: authorized in simulation' },
  { from: 180, text: 'The swap executes through Zodiac Roles on the local fork' },
  { from: 270, text: 'Verify before you delegate.' },
] as const;

export const HERO_LABEL = 'Animation based on recorded local-fork evidence · not a live verification';

const fade = (f: number, start: number, len = 12) =>
  interpolate(f, [start, start + len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

const Box: React.FC<{
  x: number;
  y: number;
  w: number;
  tone: 'neutral' | 'brand' | 'reject' | 'ok';
  opacity: number;
  lift?: number;
  children: React.ReactNode;
}> = ({ x, y, w, tone, opacity, lift = 0, children }) => {
  const tones = {
    neutral: { bg: '#1A2D44', border: C.slateLight },
    brand: { bg: '#1F3B66', border: C.signalLight },
    reject: { bg: '#3A1E27', border: C.mismatchLight },
    ok: { bg: '#123A2F', border: C.okLight },
  }[tone];
  return (
    <div
      style={{
        position: 'absolute',
        left: x - w / 2,
        top: y + (1 - lift) * 16,
        width: w,
        padding: '18px 24px',
        borderRadius: 14,
        border: `2px solid ${tones.border}`,
        background: tones.bg,
        color: C.paper,
        textAlign: 'center',
        opacity,
        fontFamily: FONT.sans,
      }}
    >
      {children}
    </div>
  );
};

const Line: React.FC<{ d: string; opacity: number }> = ({ d, opacity }) => (
  <path d={d} stroke={C.slateLight} strokeWidth={2} strokeDasharray="8 8" fill="none" opacity={opacity} />
);

export const HeroLoop: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = (start: number) => spring({ frame: f - start, fps, config: { damping: 200 } });
  // Fade everything out at the end so the loop restarts cleanly.
  const outro = interpolate(f, [HERO_DURATION - 15, HERO_DURATION - 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const step = [...HERO_STEPS].reverse().find((s) => f >= s.from)!;
  const allowance = f < 210 ? 0.05 : 0.04;
  const barFill = interpolate(f, [195, 225], [1, 0.8], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const tagline = fade(f, 270, 18);
  const sub = { fontSize: 22, color: C.slateLight, marginTop: 6 } as const;
  const big = { fontSize: 30, fontWeight: 600 } as const;

  return (
    <AbsoluteFill style={{ background: C.deep, fontFamily: FONT.sans, opacity: outro }}>
      <svg width={1280} height={720} style={{ position: 'absolute' }}>
        <Line d="M640 150 L640 230" opacity={fade(f, 50)} />
        <Line d="M520 285 L330 285 L330 400" opacity={fade(f, 75)} />
        <Line d="M760 285 L950 285 L950 400" opacity={fade(f, 150)} />
      </svg>

      <Box x={640} y={40} w={420} tone="neutral" opacity={fade(f, 0)} lift={pop(0)}>
        <div style={big}>Autonomous agent</div>
        <div style={sub}>
          Role allowance{' '}
          <span style={{ fontFamily: FONT.mono, color: C.paper }}>{allowance.toFixed(2)} WETH</span>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: C.line, marginTop: 12 }}>
          <div style={{ height: 8, borderRadius: 4, width: `${barFill * 100}%`, background: C.signalLight }} />
        </div>
      </Box>

      <Box x={640} y={230} w={440} tone="brand" opacity={fade(f, 45)} lift={pop(45)}>
        <div style={{ fontSize: 40, fontWeight: 700 }}>Bursar</div>
        <div style={sub}>Inspect · Test · Verify</div>
      </Box>

      <Box x={330} y={400} w={430} tone="reject" opacity={fade(f, 80)} lift={pop(80)}>
        <div style={{ ...big, fontFamily: FONT.mono }}>0.08 WETH</div>
        <div style={{ fontSize: 26, fontWeight: 600, marginTop: 6, color: C.mismatchLight }}>
          Rejected in simulation
        </div>
        <div style={{ ...sub, fontFamily: FONT.mono, fontSize: 19 }}>Roles: AllowanceExceeded</div>
      </Box>

      <Box x={950} y={400} w={430} tone="ok" opacity={fade(f, 130)} lift={pop(130)}>
        <div style={{ ...big, fontFamily: FONT.mono }}>0.01 WETH</div>
        <div style={{ fontSize: 24, fontWeight: 600, marginTop: 6, color: C.okLight }}>
          {f < 180 ? 'Authorized in simulation' : 'Executed through Zodiac Roles'}
        </div>
        <div style={{ ...sub, fontSize: 19, opacity: fade(f, 190) }}>
          <span style={{ fontFamily: FONT.mono, color: C.paper }}>+15.485792 USDC</span>
          <br />
          allowance 0.05 → 0.04 WETH
        </div>
      </Box>

      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 600,
          textAlign: 'center',
          color: f >= 270 ? C.paper : C.slateLight,
          fontSize: f >= 270 ? 38 : 26,
          fontWeight: f >= 270 ? 700 : 500,
          opacity: f >= 270 ? tagline : fade(f, step.from, 10),
        }}
      >
        {step.text}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 22,
          textAlign: 'center',
          color: C.slateLight,
          fontSize: 17,
        }}
      >
        {HERO_LABEL}
      </div>
    </AbsoluteFill>
  );
};
