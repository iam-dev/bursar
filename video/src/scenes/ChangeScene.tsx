import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import drift from '../../../app/e2e/screenshots/recorded-drift.png';
import revocation from '../../../app/e2e/screenshots/recorded-revocation.png';
import { C, EVIDENCE, FONT } from '../brand';
import { EvidenceBadge, Kicker } from '../components/EvidenceBadge';
import { Field } from '../components/Field';
import { ScreenPan } from '../components/ScreenPan';
import { Stage3D } from '../components/Stage3D';
import { useCue, useCueSpring, useSceneFade } from '../scene-context';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

type Side = { when: string; big: string; small: string; color: string };

/** Before and after at a glance; the values are read from the recorded screenshots. */
const BeforeAfter: React.FC<{ before: Side; after: Side; afterOn: number }> = ({ before, after, afterOn }) => {
  const card = (s: Side, on: number) => (
    <div
      style={{
        flex: 1,
        padding: '12px 18px',
        borderRadius: 14,
        background: 'rgba(16,43,70,0.95)',
        borderTop: `6px solid ${s.color}`,
        opacity: 0.2 + 0.8 * on,
      }}
    >
      <div style={{ fontSize: 19, color: C.slateLight, fontWeight: 600, letterSpacing: '0.04em' }}>{s.when}</div>
      <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.15 }}>{s.big}</div>
      <div style={{ fontSize: 22, color: s.color, fontWeight: 600 }}>{s.small}</div>
    </div>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: FONT.sans, color: '#fff' }}>
      {card(before, 1)}
      <div style={{ fontSize: 40, color: C.slateLight, opacity: afterOn }}>→</div>
      {card(after, afterOn)}
    </div>
  );
};

const Column: React.FC<{
  left: number;
  on: number;
  title: string;
  sub: string;
  children: React.ReactNode;
}> = ({ left, on, title, sub, children }) => (
  <div
    style={{
      position: 'absolute',
      left,
      top: 104,
      width: 860,
      opacity: on,
      transform: `translateY(${(1 - on) * 30}px)`,
      fontFamily: FONT.sans,
      color: '#fff',
    }}
  >
    <div style={{ marginBottom: 12 }}>
      <span style={{ fontSize: 34, fontWeight: 700 }}>{title}</span>
      <span style={{ fontSize: 22, color: C.slateLight, marginLeft: 14 }}>{sub}</span>
    </div>
    {children}
  </div>
);

export const ChangeScene: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useSceneFade();
  const revoke = useCue('revoke');
  const driftAt = useCue('drift');
  const recOn = useCueSpring('recorded', -10);
  // Both columns show faintly while the recorded runs are introduced, then come forward in turn.
  const revOn = Math.max(0.35 * recOn, useCueSpring('revoke', -8));
  const driftOn = Math.max(0.35 * recOn, useCueSpring('drift', -8));
  const revAfter = interpolate(frame, [revoke + 40, revoke + 50], [0, 1], clamp);
  const driftAfter = interpolate(frame, [driftAt + 40, driftAt + 50], [0, 1], clamp);
  const stamp = useCueSpring('noLonger', 0, 14);

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={{ position: [Math.cos(frame * 0.003) * 3, 2.4, 12], target: [0, 0.5, 0] }}>
        <Field seed={41} color="#F08A7E" />
      </Stage3D>
      <Kicker n="04" label="When permissions change" />
      <EvidenceBadge text={EVIDENCE.recorded} opacity={recOn} />

      <Column left={80} on={revOn} title="Revocation" sub="owner removes the agent's membership">
        <BeforeAfter
          before={{ when: 'BEFORE · BLOCK 65,890,314', big: 'Swap permitted', small: 'authorized action succeeded', color: C.okLight }}
          after={{ when: 'AFTER · BLOCK 65,890,315', big: 'Swap rejected', small: 'Roles: NoMembership', color: C.mismatchLight }}
          afterOn={revAfter}
        />
        <ScreenPan
          src={revocation}
          imageWidth={2200}
          imageHeight={4454}
          width={860}
          height={420}
          style={{ position: 'relative', marginTop: 14 }}
          keys={[
            { frame: revoke - 10, y: 1980, zoom: 1 },
            { frame: revoke + 70, y: 2420, zoom: 1 },
          ]}
          highlights={[
            { from: revoke, to: revoke + 40, x: 100, y: 1996, w: 2000, h: 200, color: C.okLight },
            { from: revoke + 45, x: 100, y: 3044, w: 2000, h: 200, color: C.mismatchLight },
          ]}
        />
      </Column>

      <Column left={980} on={driftOn} title="Permission drift" sub="owner raises the role's allowance">
        <BeforeAfter
          before={{ when: 'BEFORE · BLOCK 65,890,325', big: '0.05 WETH', small: 'matches preset', color: C.okLight }}
          after={{ when: 'AFTER · BLOCK 65,890,326', big: '0.10 WETH', small: 'permission mismatch', color: C.mismatchLight }}
          afterOn={driftAfter}
        />
        <ScreenPan
          src={drift}
          imageWidth={2200}
          imageHeight={4142}
          width={860}
          height={420}
          style={{ position: 'relative', marginTop: 14 }}
          keys={[
            { frame: driftAt - 10, y: 1560, zoom: 1 },
            { frame: driftAt + 70, y: 1980, zoom: 1 },
          ]}
          highlights={[
            { from: driftAt, to: driftAt + 40, x: 100, y: 1786, w: 2000, h: 160, color: C.okLight },
            { from: driftAt + 45, x: 100, y: 2686, w: 2000, h: 150, color: C.mismatchLight },
          ]}
        />
      </Column>

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingBottom: 60 }}>
        <div
          style={{
            padding: '22px 40px',
            borderRadius: 16,
            background: 'rgba(180,35,24,0.94)',
            color: '#fff',
            fontFamily: FONT.sans,
            fontSize: 44,
            fontWeight: 700,
            opacity: stamp,
            transform: `scale(${interpolate(stamp, [0, 1], [1.3, 1])}) rotate(-2deg)`,
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
          }}
        >
          The earlier verification no longer applies
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
