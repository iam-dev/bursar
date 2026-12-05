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

const Label: React.FC<{ title: string; sub: string; left: number; on: number }> = ({ title, sub, left, on }) => (
  <div style={{ position: 'absolute', left, top: 104, fontFamily: FONT.sans, color: '#fff', opacity: on }}>
    <span style={{ fontSize: 32, fontWeight: 600 }}>{title}</span>
    <span style={{ fontSize: 22, color: C.slateLight, marginLeft: 14 }}>{sub}</span>
  </div>
);

export const ChangeScene: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useSceneFade();
  const revoke = useCue('revoke');
  const driftAt = useCue('drift');
  const recOn = useCueSpring('recorded', -10);
  // Both panels show faintly while the recorded runs are introduced, then come forward in turn.
  const revOn = Math.max(0.35 * recOn, useCueSpring('revoke', -8));
  const driftOn = Math.max(0.35 * recOn, useCueSpring('drift', -8));
  const stamp = useCueSpring('noLonger', 0, 14);

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={{ position: [Math.cos(frame * 0.003) * 3, 2.4, 12], target: [0, 0.5, 0] }}>
        <Field seed={41} color="#F08A7E" />
      </Stage3D>
      <Kicker n="04" label="When permissions change" />
      <EvidenceBadge text={EVIDENCE.recorded} opacity={recOn} />

      <Label title="Revocation" sub="owner removes the agent's membership" left={80} on={revOn} />
      <ScreenPan
        src={revocation}
        imageWidth={2200}
        imageHeight={4454}
        width={860}
        height={690}
        style={{ left: 80, top: 160, opacity: revOn, transform: `translateY(${(1 - revOn) * 30}px)` }}
        keys={[
          { frame: revoke - 10, y: 1830, zoom: 1 },
          { frame: revoke + 70, y: 2420, zoom: 1 },
        ]}
        highlights={[
          { from: revoke, to: revoke + 40, x: 100, y: 1996, w: 2000, h: 200, color: C.okLight },
          { from: revoke + 45, x: 100, y: 3044, w: 2000, h: 200, color: C.mismatchLight },
        ]}
      />

      <Label title="Permission drift" sub="owner raises the allowance to 0.10 WETH" left={980} on={driftOn} />
      <ScreenPan
        src={drift}
        imageWidth={2200}
        imageHeight={4142}
        width={860}
        height={690}
        style={{ left: 980, top: 160, opacity: driftOn, transform: `translateY(${(1 - driftOn) * 30}px)` }}
        keys={[
          { frame: driftAt - 10, y: 1540, zoom: 1 },
          { frame: driftAt + 70, y: 1700, zoom: 1 },
        ]}
        highlights={[
          { from: driftAt, to: driftAt + 40, x: 100, y: 1786, w: 2000, h: 160, color: C.okLight },
          { from: driftAt + 45, x: 100, y: 2686, w: 2000, h: 150, color: C.mismatchLight },
        ]}
      />

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingBottom: 120 }}>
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
