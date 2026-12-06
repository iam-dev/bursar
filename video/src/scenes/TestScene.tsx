import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import demo from '../../../app/e2e/screenshots/recorded-demo.png';
import expanded from '../../../app/e2e/screenshots/recorded-control-expanded.png';
import { C, EVIDENCE, FONT } from '../brand';
import { EvidenceBadge, Kicker, Pill } from '../components/EvidenceBadge';
import { Field } from '../components/Field';
import { ScreenPan } from '../components/ScreenPan';
import { Stage3D } from '../components/Stage3D';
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

/** From mcp/evidence/agent-transcript-d65a7e4.json (recorded local-fork run, commit d65a7e4). */
const AGENT_LINES: Line[] = [
  { cue: 'agent', delay: 10, kind: 'note', text: '# Roles enforces; Bursar answers with evidence' },
  { cue: 'plan', kind: 'note', text: 'tick 1 · Safe holds 0 USDC · target 10 USDC' },
  { cue: 'plan', delay: 14, kind: 'in', text: '→ bursar_inspect(Safe 0xca1F…b0Db)' },
  { cue: 'plan', delay: 28, kind: 'ok', text: '← verified within scope · block 65,890,314' },
  { cue: 'rejected', delay: -12, kind: 'in', text: '→ bursar_test_action(swap 0.08 WETH)' },
  { cue: 'rejected', delay: 6, kind: 'bad', text: '← rejected: ConditionViolation(AllowanceExceeded)' },
  { cue: 'revised', kind: 'note', text: 'decide: revise input 0.08 → 0.01 WETH' },
  { cue: 'revised', delay: 12, kind: 'in', text: '→ bursar_test_action(swap 0.01 WETH)' },
  { cue: 'revised', delay: 24, kind: 'ok', text: '← authorized in simulation, this block' },
  { cue: 'swap', kind: 'ok', text: 'execute: tx 0x787e…5ce1 · block 65,890,315' },
  { cue: 'stop', kind: 'note', text: 'tick 2 · Safe holds 15.49 USDC ≥ target' },
  { cue: 'stop', delay: 12, kind: 'note', text: 'decide: no trade' },
];

const LINE_COLOR: Record<Line['kind'], string> = {
  in: '#CFE2F7',
  note: C.slateLight,
  ok: C.okLight,
  bad: C.mismatchLight,
};

/** The agent's decision, simplified into four steps (review, 6 Dec). */
const STEPS: { cue: string; delay?: number; n: string; label: string; big: string; small: string; color: string }[] = [
  { cue: 'plan', delay: 20, n: '01', label: 'Proposed action', big: 'Swap 0.08 WETH', small: 'toward a 10 USDC target', color: C.signalLight },
  { cue: 'rejected', delay: 6, n: '02', label: 'Bursar evidence', big: 'Exceeds authorized input', small: 'rejected by Roles: AllowanceExceeded', color: C.mismatchLight },
  { cue: 'revised', delay: 10, n: '03', label: 'Revised action', big: 'Swap 0.01 WETH', small: 'authorized in simulation · swapped once', color: C.okLight },
  { cue: 'stop', delay: 6, n: '04', label: 'Agent decision', big: 'Stop trading', small: 'target met · no trade', color: C.slateLight },
];

const AgentPanel: React.FC<{ opacity: number }> = ({ opacity }) => {
  const frame = useCurrentFrame();
  const cues: Record<string, number> = {
    agent: useCue('agent'),
    plan: useCue('plan'),
    rejected: useCue('rejected'),
    revised: useCue('revised'),
    swap: useCue('swap'),
    stop: useCue('stop'),
  };
  return (
    <AbsoluteFill style={{ opacity, transform: `translateY(${(1 - opacity) * 30}px)` }}>
      <div
        style={{
          position: 'absolute',
          left: 70,
          top: 120,
          width: 930,
          height: 720,
          borderRadius: 18,
          background: 'rgba(7,19,33,0.94)',
          border: `1px solid ${C.line}`,
          boxShadow: '0 30px 90px rgba(0,0,0,0.55)',
          fontFamily: FONT.mono,
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '14px 24px', background: 'rgba(16,43,70,0.9)', color: C.slateLight, fontSize: 20 }}>
          demo agent ⇄ Bursar MCP server · 2 read-only tools
        </div>
        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 11 }}>
          {AGENT_LINES.map((l, i) => {
            const at = cues[l.cue] + (l.delay ?? 0);
            const on = interpolate(frame, [at, at + 8], [0, 1], clamp);
            return (
              <div key={i} style={{ fontSize: 23, color: LINE_COLOR[l.kind], opacity: on, whiteSpace: 'nowrap' }}>
                {l.text}
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 1040, top: 120, width: 820, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {STEPS.map((s) => {
          const at = cues[s.cue] + (s.delay ?? 0);
          const on = interpolate(frame, [at, at + 10], [0, 1], clamp);
          return (
            <div
              key={s.n}
              style={{
                padding: '14px 24px',
                borderRadius: 14,
                background: 'rgba(16,43,70,0.94)',
                borderLeft: `7px solid ${s.color}`,
                fontFamily: FONT.sans,
                color: '#fff',
                opacity: 0.18 + 0.82 * on,
                transform: `translateX(${(1 - on) * 24}px)`,
              }}
            >
              <div style={{ fontSize: 21, color: C.slateLight, fontWeight: 600, letterSpacing: '0.06em' }}>
                {s.n} · {s.label.toUpperCase()}
              </div>
              <div style={{ fontSize: 46, fontWeight: 700, letterSpacing: '-0.01em', marginTop: 2 }}>{s.big}</div>
              <div style={{ fontSize: 23, color: s.color }}>{s.small}</div>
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
