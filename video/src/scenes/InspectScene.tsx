import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import demo from '../../../app/e2e/screenshots/recorded-demo.png';
import { C, EVIDENCE, FONT } from '../brand';
import { EvidenceBadge, Kicker, Pill } from '../components/EvidenceBadge';
import { Field } from '../components/Field';
import { ScreenPan } from '../components/ScreenPan';
import { Stage3D } from '../components/Stage3D';
import { useCue, useCueSpring, useSceneFade } from '../scene-context';

const PRESET_FIELDS: [string, string][] = [
  ['Target', 'Universal Router 2.1.2'],
  ['Function', 'execute(): one V3 exact-in swap'],
  ['Operation', 'call only, no delegatecall'],
  ['Token pair', 'WETH → USDC, 0.05% pool'],
  ['Recipient', 'the Safe'],
  ['Allowance', '0.05 WETH, no refill'],
];

export const InspectScene: React.FC = () => {
  const fade = useSceneFade();
  const what = useCue('what');
  const policy = useCue('policy');
  const budget = useCue('budget');
  const preset = useCue('preset');
  const matches = useCue('matches');
  const presetIn = useCueSpring('preset', -6);
  const mOn = useCueSpring('matches');
  const xOn = useCueSpring('mismatch');
  const uOn = useCueSpring('unknown');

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
        width={1100}
        height={770}
        style={{ left: 70 + (1 - presetIn) * 340, top: 120 }}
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
      {/* Preset comparison */}
      <div
        style={{
          position: 'absolute',
          left: 1240,
          top: 150,
          width: 620,
          fontFamily: FONT.sans,
          color: '#fff',
          opacity: presetIn,
          transform: `translateX(${(1 - presetIn) * 60}px)`,
        }}
      >
        <div style={{ fontSize: 24, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.slateLight, fontWeight: 600 }}>
          Compared byte for byte with the preset
        </div>
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {PRESET_FIELDS.map(([k, v], i) => {
            const on = interpolate(presetIn, [0.15 + i * 0.12, 0.3 + i * 0.12], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            return (
              <div
                key={k}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 16,
                  padding: '11px 18px',
                  borderRadius: 10,
                  background: 'rgba(16,43,70,0.85)',
                  borderLeft: `5px solid ${C.signalLight}`,
                  opacity: on,
                  fontSize: 25,
                }}
              >
                <span style={{ color: C.slateLight }}>{k}</span>
                <span style={{ fontFamily: FONT.mono, fontSize: 22, textAlign: 'right' }}>{v}</span>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 30, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
          <Pill color={C.ok} on={mOn}>✓ matches preset</Pill>
          <Pill color={C.mismatch} on={xOn}>✕ permission mismatch</Pill>
          <Pill color={C.inconclusive} on={uOn}>? unknown</Pill>
        </div>
      </div>
    </AbsoluteFill>
  );
};
