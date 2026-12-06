import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import demo from '../../../app/e2e/screenshots/recorded-demo.png';
import expanded from '../../../app/e2e/screenshots/recorded-control-expanded.png';
import { C, EVIDENCE, FONT } from '../brand';
import { EvidenceBadge, Kicker, Pill } from '../components/EvidenceBadge';
import { Field } from '../components/Field';
import { ScreenPan } from '../components/ScreenPan';
import { Stage3D } from '../components/Stage3D';
import { HERO_HOLD, Hero3DShot } from '../hero3d/Hero3DShot';
import { useCue, useCueSpring, useSceneFade } from '../scene-context';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** The six controls and their recorded outcomes (app/e2e/screenshots/recorded-demo.png). */
const CONTROLS: { name: string; outcome: 'Allowed' | 'Rejected'; reason: string }[] = [
  { name: 'Authorized swap', outcome: 'Allowed', reason: 'authorized action succeeded' },
  { name: 'Token transfer', outcome: 'Rejected', reason: 'TargetAddressNotAllowed' },
  { name: 'Changed recipient', outcome: 'Rejected', reason: 'ParameterNotAllowed' },
  { name: 'Over the allowance', outcome: 'Rejected', reason: 'AllowanceExceeded' },
  { name: 'Token approval', outcome: 'Rejected', reason: 'TargetAddressNotAllowed' },
  { name: 'Unapproved token', outcome: 'Rejected', reason: 'ParameterNotAllowed' },
];

type Line = { cue: string; delay?: number; kind: 'in' | 'note' | 'ok' | 'bad'; text: string };

/**
 * Compact evidence strip beside the hero (#21 amendment A3), from
 * mcp/evidence/agent-transcript-d65a7e4.json (recorded local-fork run, commit d65a7e4).
 */
export const AGENT_LINES: Line[] = [
  { cue: 'plan', delay: 14, kind: 'ok', text: '→ bursar_inspect · verified within scope · block 65,890,314' },
  { cue: 'rejected', delay: -12, kind: 'bad', text: '→ bursar_test_action 0.08 WETH · AllowanceExceeded' },
  { cue: 'revised', delay: 12, kind: 'ok', text: '→ bursar_test_action 0.01 WETH · authorized in simulation' },
  { cue: 'swap', kind: 'ok', text: 'execute · tx 0x787e…5ce1 · block 65,890,315' },
  { cue: 'stop', delay: 12, kind: 'note', text: 'tick 2 · target met · decide: no trade' },
];
export const TRANSCRIPT_PATH = 'mcp/evidence/agent-transcript-d65a7e4.json';

const LINE_COLOR: Record<Line['kind'], string> = {
  in: '#CFE2F7',
  note: C.slateLight,
  ok: C.okLight,
  bad: C.mismatchLight,
};

/**
 * Hero scene time at each agent cue (builder-approved mapping, 6 Dec). From `swap` on the scene runs
 * in real time to the held result: the narration leaves under a second between `swap` and `stop`,
 * so pinning 16 s to `stop` would play the execution about four times too fast.
 */
export const HERO_KEYS: readonly (readonly [string, number])[] = [
  ['agent', 0],
  ['plan', 3.2],
  ['rejected', 6],
  ['revised', 9],
  ['swap', 12],
];

export const heroTime = (frame: number, cueFrames: number[], fps: number): number => {
  const last = cueFrames[cueFrames.length - 1];
  if (frame >= last) return Math.min(HERO_HOLD, HERO_KEYS[HERO_KEYS.length - 1][1] + (frame - last) / fps);
  return interpolate(frame, cueFrames, HERO_KEYS.map((k) => k[1]), clamp);
};

const STAGE = { left: 60, top: 100, width: 1800, height: 760 };

const AgentPanel: React.FC<{ opacity: number }> = ({ opacity }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cues: Record<string, number> = {
    agent: useCue('agent'),
    plan: useCue('plan'),
    rejected: useCue('rejected'),
    revised: useCue('revised'),
    swap: useCue('swap'),
    stop: useCue('stop'),
  };
  const t = heroTime(frame, HERO_KEYS.map(([c]) => cues[c]), fps);
  return (
    <AbsoluteFill style={{ opacity }}>
      <Hero3DShot
        t={t}
        width={STAGE.width}
        height={STAGE.height}
        disclosure={false}
        visible={opacity > 0}
        style={{ position: 'absolute', left: STAGE.left, top: STAGE.top, borderRadius: 18, border: `1px solid ${C.line}` }}
      />
      <div
        style={{
          position: 'absolute',
          left: STAGE.left + 26,
          top: STAGE.top + 22,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontFamily: FONT.mono,
          fontSize: 23,
        }}
      >
        <div style={{ color: C.slateLight, fontSize: 20, letterSpacing: '0.04em' }}>demo agent ⇄ Bursar MCP server · {TRANSCRIPT_PATH}</div>
        {AGENT_LINES.map((l, i) => {
          const at = cues[l.cue] + (l.delay ?? 0);
          const on = interpolate(frame, [at, at + 8], [0, 1], clamp);
          return (
            <div key={i} style={{ color: LINE_COLOR[l.kind], opacity: on, whiteSpace: 'nowrap' }}>
              {l.text}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const TestScene: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useSceneFade();
  const positive = useCue('positive');
  const negatives = useCue('negatives');
  const decoded = useCue('decoded');
  const agent = useCue('agent');
  const list = useCueSpring('controls', -6);
  const toExpanded = interpolate(frame, [decoded - 6, decoded + 8], [0, 1], clamp);
  const toAgent = interpolate(frame, [agent - 4, agent + 12], [0, 1], clamp);
  const incOn = useCueSpring('inconclusive');
  const simOn = useCueSpring('simulated');
  const lastNegative = negatives + 4 * 22;
  const total = interpolate(frame, [lastNegative + 10, lastNegative + 22], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={{ position: [Math.sin(frame * 0.003) * 2, 2.8, 12], target: [0, 0.4, 0] }}>
        <Field seed={23} />
      </Stage3D>
      <Kicker n="02" label={toAgent > 0.5 ? 'An agent asks first' : 'Test'} />
      <EvidenceBadge text={toAgent > 0.5 ? EVIDENCE.agentRun : EVIDENCE.recorded} />

      <AbsoluteFill style={{ opacity: 1 - toAgent }}>
        {/* Primary: the six controls and their outcomes. */}
        <div style={{ position: 'absolute', left: 70, top: 112, width: 1000, fontFamily: FONT.sans, color: '#fff', opacity: list }}>
          <div style={{ fontSize: 23, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.slateLight, fontWeight: 600 }}>
            Six controls · from the agent's address · same block
          </div>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {CONTROLS.map((c, i) => {
              const at = i === 0 ? positive : negatives + (i - 1) * 22;
              const on = interpolate(frame, [at, at + 8], [0, 1], clamp);
              const color = c.outcome === 'Allowed' ? C.okLight : C.signalLight;
              return (
                <div
                  key={c.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 20px',
                    borderRadius: 12,
                    background: 'rgba(16,43,70,0.92)',
                    borderLeft: `7px solid ${color}`,
                    opacity: 0.3 + 0.7 * on,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 34, fontWeight: 600 }}>{c.name}</div>
                    <div style={{ fontSize: 19, fontFamily: FONT.mono, color: C.slateLight, opacity: on }}>{c.reason}</div>
                  </div>
                  <div
                    style={{
                      fontSize: 30,
                      fontWeight: 700,
                      color: '#fff',
                      background: c.outcome === 'Allowed' ? C.ok : C.signal,
                      padding: '6px 18px',
                      borderRadius: 999,
                      opacity: on,
                    }}
                  >
                    {c.outcome === 'Allowed' ? '✓ Allowed' : '✕ Rejected'}
                  </div>
                </div>
              );
            })}
          </div>
          <div
            style={{
              marginTop: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 22,
              padding: '10px 22px',
              borderRadius: 12,
              background: 'rgba(21,112,79,0.92)',
              opacity: total,
              transform: `scale(${0.96 + 0.04 * total})`,
              transformOrigin: 'left center',
            }}
          >
            <div style={{ fontSize: 58, fontWeight: 800 }}>6/6</div>
            <div style={{ fontSize: 28, fontWeight: 600 }}>expected outcomes, each with an established reason</div>
          </div>
        </div>

        {/* Secondary: the evidence behind one control. */}
        <ScreenPan
          src={demo}
          imageWidth={2200}
          imageHeight={4308}
          width={780}
          height={600}
          style={{ left: 1100, top: 130, opacity: (1 - toExpanded) * list }}
          keys={[{ frame: 0, y: 1840, zoom: 1.0 }]}
          highlights={[
            { from: positive, x: 96, y: 1866, w: 2008, h: 200, color: C.okLight },
            { from: negatives, x: 96, y: 2080, w: 2008, h: 1200, color: C.signalLight },
          ]}
        />
        <ScreenPan
          src={expanded}
          imageWidth={2000}
          imageHeight={1842}
          width={780}
          height={600}
          style={{ left: 1100, top: 130, opacity: toExpanded }}
          keys={[
            { frame: decoded, y: 0, zoom: 1 },
            { frame: decoded + 35, y: 0, zoom: 1 },
            { frame: decoded + 85, y: 1100, zoom: 1.05 },
          ]}
          highlights={[{ from: decoded + 85, x: 8, y: 1590, w: 1984, h: 230, color: C.okLight }]}
        />
        <div
          style={{
            position: 'absolute',
            left: 1100,
            top: 130,
            width: 780,
            padding: '8px 18px',
            boxSizing: 'border-box',
            borderRadius: '18px 18px 0 0',
            background: 'rgba(11,25,41,0.88)',
            fontFamily: FONT.sans,
            fontSize: 20,
            color: C.slateLight,
            opacity: toExpanded,
          }}
        >
          Evidence for one control: "Over the allowance", decoded
        </div>
        <div
          style={{
            position: 'absolute',
            left: 1100,
            top: 680,
            width: 780,
            padding: '12px 18px',
            boxSizing: 'border-box',
            borderRadius: '0 0 18px 18px',
            background: 'rgba(148,98,0,0.94)',
            fontFamily: FONT.sans,
            fontSize: 21,
            fontWeight: 600,
            color: '#fff',
            opacity: simOn,
          }}
        >
          Simulated from the agent's address on a local fork of Base; not signed by the agent's key.
        </div>
        <div style={{ position: 'absolute', left: 1100, top: 760, opacity: Math.max(0.0001, incOn) }}>
          <Pill color={C.inconclusive} on={incOn} size={22}>
            unexplained failure → inconclusive, never a pass
          </Pill>
        </div>
      </AbsoluteFill>

      <AgentPanel opacity={toAgent} />
    </AbsoluteFill>
  );
};
