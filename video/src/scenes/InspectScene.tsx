import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import demo from '../../../app/e2e/screenshots/recorded-demo.png';
import { C, EVIDENCE, FONT } from '../brand';
import { EvidenceBadge, Kicker, Pill } from '../components/EvidenceBadge';
import { Field } from '../components/Field';
import { ScreenPan } from '../components/ScreenPan';
import { Stage3D } from '../components/Stage3D';
import { useCue, useCueSpring, useSceneFade } from '../scene-context';

/** The agent's authority at a glance (values from the recorded demo screenshot and the preset). */
const KEY_VALUES: { label: string; value: string; sub: string; cue: 'policy' | 'budget' | 'recipient' }[] = [
  { label: 'Permitted action', value: 'WETH → USDC', sub: 'Uniswap Universal Router, one pool', cue: 'policy' },
  { label: 'Authorized input', value: '0.05 WETH', sub: 'in total · no refill', cue: 'budget' },
  { label: 'Recipient', value: 'the Safe only', sub: 'swap output returns to the treasury', cue: 'recipient' },
];

const PRESET_FIELDS: [string, string][] = [
  ['Target', 'Universal Router 2.1.2'],
  ['Function', 'execute(): one V3 exact-in swap'],
  ['Operation', 'call only, no delegatecall'],
  ['Token pair', 'WETH → USDC, 0.05% pool'],
  ['Recipient', 'the Safe'],
  ['Allowance', '0.05 WETH, no refill'],
];

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const InspectScene: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useSceneFade();
  const what = useCue('what');
  const policy = useCue('policy');
  const budget = useCue('budget');
  const preset = useCue('preset');
  const matches = useCue('matches');
  const side = useCueSpring('policy', -8);
  const presetIn = useCueSpring('preset', -6);
  const mOn = useCueSpring('matches');
  const xOn = useCueSpring('mismatch');
  const uOn = useCueSpring('unknown');
  const cueAt = { policy, budget, recipient: useCue('recipient') };

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={{ position: [0, 2.5, 13], target: [0, 0.5, 0] }}>
        <Field seed={11} />
      </Stage3D>
      <Kicker n="01" label="Inspect" />
      <EvidenceBadge text={EVIDENCE.recorded} />
      <ScreenPan
        src={demo}
        imageWidth={2200}
        imageHeight={4308}
        width={1060}
        height={740}
        style={{ left: 70 + (1 - side) * 360, top: 120 }}
        keys={[
          { frame: 0, y: 0, x: 0, zoom: 1 },
          { frame: what - 4, y: 0, x: 0, zoom: 1 },
          { frame: what + 18, y: 690, x: 60, zoom: 1.12 },
          { frame: matches - 10, y: 690, x: 60, zoom: 1.12 },
          { frame: matches + 14, y: 1190, x: 60, zoom: 1.12 },
        ]}
        highlights={[
          { from: 8, to: what, x: 96, y: 508, w: 2008, h: 176, color: C.inconclusiveLight },
          { from: policy, to: budget, x: 120, y: 820, w: 1960, h: 130 },
          { from: budget, to: preset + 30, x: 120, y: 940, w: 1100, h: 70 },
          { from: matches, x: 100, y: 1222, w: 648, h: 540, color: C.okLight },
        ]}
      />
      <div
        style={{
          position: 'absolute',
          left: 1170,
          top: 120,
          width: 690,
          fontFamily: FONT.sans,
          color: '#fff',
          opacity: side,
          transform: `translateX(${(1 - side) * 60}px)`,
        }}
      >
        {/* Key values, large: what the agent may do, how much, and where the output goes. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {KEY_VALUES.map((k) => {
            const on = interpolate(frame, [cueAt[k.cue] - 4, cueAt[k.cue] + 8], [0, 1], clamp);
            const compact = presetIn;
            return (
              <div
                key={k.label}
                style={{
                  padding: `${14 - 6 * compact}px 22px`,
                  borderRadius: 12,
                  background: 'rgba(16,43,70,0.92)',
                  borderLeft: `6px solid ${C.okLight}`,
                  opacity: 0.2 + 0.8 * on,
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  gap: 16,
                }}
              >
                <div>
                  <div style={{ fontSize: 22, color: C.slateLight, fontWeight: 600 }}>{k.label}</div>
                  <div style={{ fontSize: 22 - 4 * compact, color: C.slateLight, opacity: 1 - compact * 0.4 }}>{k.sub}</div>
                </div>
                <div style={{ fontSize: 52 - 14 * compact, fontWeight: 700, letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
                  {k.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* The exact comparison and its three possible outcomes. */}
        <div style={{ opacity: presetIn, marginTop: 18 }}>
          <div style={{ fontSize: 21, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.slateLight, fontWeight: 600 }}>
            Supported role configuration vs. documented preset
          </div>
          <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
            {PRESET_FIELDS.map(([k, v], i) => {
              const on = interpolate(presetIn, [0.15 + i * 0.1, 0.3 + i * 0.1], [0, 1], clamp);
              return (
                <div
                  key={k}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 8,
                    background: 'rgba(16,43,70,0.85)',
                    borderLeft: `4px solid ${C.signalLight}`,
                    opacity: on,
                  }}
                >
                  <div style={{ fontSize: 17, color: C.slateLight }}>{k}</div>
                  <div style={{ fontFamily: FONT.mono, fontSize: 17 }}>{v}</div>
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Pill color={C.ok} on={mOn} size={24}>✓ matches preset</Pill>
            <Pill color={C.mismatch} on={xOn} size={24}>✕ permission mismatch</Pill>
            <Pill color={C.inconclusive} on={uOn} size={24}>? unknown</Pill>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
