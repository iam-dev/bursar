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

const CONTROLS: [string, string, string][] = [
  ['Authorized swap', 'authorized action succeeded', C.okLight],
  ['Token transfer', 'rejected · TargetAddressNotAllowed', C.signalLight],
  ['Changed recipient', 'rejected · ParameterNotAllowed', C.signalLight],
  ['Over the allowance', 'rejected · AllowanceExceeded', C.signalLight],
  ['Token approval', 'rejected · TargetAddressNotAllowed', C.signalLight],
  ['Unapproved token', 'rejected · ParameterNotAllowed', C.signalLight],
];

type Line = { cue: string; delay?: number; kind: 'in' | 'out' | 'note' | 'ok' | 'bad'; text: string };

/** From mcp/evidence/agent-transcript-d65a7e4.json (recorded local-fork run, commit d65a7e4). */
const AGENT_LINES: Line[] = [
  { cue: 'agent', delay: 10, kind: 'note', text: "# Roles enforces; Bursar's answers are evidence, not an authorization" },
  { cue: 'plan', kind: 'note', text: 'tick 1 · Safe holds 0 USDC · target 10 USDC' },
  { cue: 'plan', delay: 14, kind: 'in', text: '→ bursar_inspect(Safe 0xca1F…b0Db)' },
  { cue: 'plan', delay: 28, kind: 'ok', text: '← verified within scope · local fork, block 65,890,314' },
  { cue: 'rejected', delay: -12, kind: 'in', text: '→ bursar_test_action(swap 0.08 WETH → USDC)' },
  { cue: 'rejected', delay: 6, kind: 'bad', text: '← rejected by Roles: ConditionViolation(AllowanceExceeded)' },
  { cue: 'revised', kind: 'note', text: 'decide: revise input 0.08 → 0.01 WETH' },
  { cue: 'revised', delay: 12, kind: 'in', text: '→ bursar_test_action(swap 0.01 WETH → USDC)' },
  { cue: 'revised', delay: 24, kind: 'ok', text: '← authorized in simulation, this exact action, this block' },
  { cue: 'swap', kind: 'ok', text: 'execute: tx 0x787e…5ce1 · block 65,890,315 · checks held' },
  { cue: 'stop', kind: 'note', text: 'tick 2 · Safe holds 15.49 USDC ≥ target' },
  { cue: 'stop', delay: 12, kind: 'note', text: 'decide: no trade' },
];

const LINE_COLOR: Record<Line['kind'], string> = {
  in: '#CFE2F7',
  out: '#CFE2F7',
  note: C.slateLight,
  ok: C.okLight,
  bad: C.mismatchLight,
};

const AgentTerminal: React.FC<{ opacity: number }> = ({ opacity }) => {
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
    <div
      style={{
        position: 'absolute',
        left: 150,
        top: 150,
        width: 1620,
        height: 690,
        borderRadius: 18,
        background: 'rgba(7,19,33,0.94)',
        border: `1px solid ${C.line}`,
        boxShadow: '0 30px 90px rgba(0,0,0,0.55)',
        opacity,
        transform: `translateY(${(1 - opacity) * 30}px)`,
        fontFamily: FONT.mono,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '16px 26px',
          background: 'rgba(16,43,70,0.9)',
          color: C.slateLight,
          fontSize: 22,
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <span>demo agent ⇄ Bursar MCP server (stdio)</span>
        <span>tools: bursar_inspect · bursar_test_action (read-only)</span>
      </div>
      <div style={{ padding: '22px 30px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {AGENT_LINES.map((l, i) => {
          const at = cues[l.cue] + (l.delay ?? 0);
          const on = interpolate(frame, [at, at + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          return (
            <div key={i} style={{ fontSize: 29, color: LINE_COLOR[l.kind], opacity: on, transform: `translateX(${(1 - on) * -12}px)` }}>
              {l.text}
            </div>
          );
        })}
      </div>
    </div>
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
  const toExpanded = interpolate(frame, [decoded - 6, decoded + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const toAgent = interpolate(frame, [agent - 4, agent + 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const incOn = useCueSpring('inconclusive');
  const simOn = useCueSpring('simulated');

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={{ position: [Math.sin(frame * 0.003) * 2, 2.8, 12], target: [0, 0.4, 0] }}>
        <Field seed={23} />
      </Stage3D>
      <Kicker n="02" label={toAgent > 0.5 ? 'An agent asks first' : 'Test'} />
      <EvidenceBadge text={toAgent > 0.5 ? EVIDENCE.agentRun : EVIDENCE.recorded} />

      <AbsoluteFill style={{ opacity: 1 - toAgent }}>
        <ScreenPan
          src={demo}
          imageWidth={2200}
          imageHeight={4308}
          width={1000}
          height={740}
          style={{ left: 70, top: 120, opacity: 1 - toExpanded }}
          keys={[{ frame: 0, y: 1780, zoom: 1.0 }]}
          highlights={[
            { from: positive, x: 96, y: 1866, w: 2008, h: 200, color: C.okLight },
            { from: negatives, x: 96, y: 2080, w: 2008, h: 1200, color: C.signalLight },
          ]}
        />
        <ScreenPan
          src={expanded}
          imageWidth={2000}
          imageHeight={1842}
          width={1000}
          height={740}
          style={{ left: 70, top: 120, opacity: toExpanded }}
          keys={[
            { frame: decoded, y: 0, zoom: 1 },
            { frame: decoded + 35, y: 0, zoom: 1 },
            { frame: decoded + 85, y: 1060, zoom: 1.05 },
          ]}
          highlights={[{ from: decoded + 85, x: 8, y: 1590, w: 1984, h: 230, color: C.okLight }]}
        />
        {/* Right column: the six controls */}
        <div style={{ position: 'absolute', left: 1120, top: 130, width: 740, fontFamily: FONT.sans, color: '#fff', opacity: list }}>
          <div style={{ fontSize: 24, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.slateLight, fontWeight: 600 }}>
            Six controls · from the agent's address · same block
          </div>
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 9 }}>
            {CONTROLS.map(([name, result, color], i) => {
              const at = i === 0 ? positive : negatives + (i - 1) * 9;
              const on = interpolate(frame, [at, at + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
              return (
                <div
                  key={name}
                  style={{
                    padding: '10px 18px',
                    borderRadius: 10,
                    background: 'rgba(16,43,70,0.88)',
                    borderLeft: `6px solid ${color}`,
                    opacity: 0.3 + 0.7 * on,
                  }}
                >
                  <div style={{ fontSize: 27, fontWeight: 600 }}>{name}</div>
                  <div style={{ fontSize: 20, fontFamily: FONT.mono, color, opacity: on }}>{result}</div>
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 18, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <Pill color={C.inconclusive} on={incOn} size={24}>unexplained failure → inconclusive, never a pass</Pill>
          </div>
        </div>
        <div
          style={{
            position: 'absolute',
            left: 70,
            top: 800,
            width: 1000,
            padding: '14px 22px',
            boxSizing: 'border-box',
            borderRadius: '0 0 18px 18px',
            background: 'rgba(148,98,0,0.92)',
            fontFamily: FONT.sans,
            fontSize: 24,
            fontWeight: 600,
            color: '#fff',
            opacity: simOn,
          }}
        >
          Simulated from the agent's address on a local fork of Base; not signed by the agent's key.
        </div>
      </AbsoluteFill>

      <AgentTerminal opacity={toAgent} />
    </AbsoluteFill>
  );
};
