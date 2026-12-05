import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, FONT } from '../brand';
import { Kicker } from '../components/EvidenceBadge';
import { Field } from '../components/Field';
import { Stage3D } from '../components/Stage3D';
import { useCueSpring, useSceneFade } from '../scene-context';

const FINDINGS = [
  {
    n: '01',
    title: 'Configuration',
    q: 'Does the role match the preset exactly, at a stated block?',
    outcomes: [
      ['matches preset', C.okLight],
      ['permission mismatch', C.mismatchLight],
      ['unknown', C.inconclusiveLight],
    ],
  },
  {
    n: '02',
    title: 'Execution evidence',
    q: 'What did each control show from the agent address?',
    outcomes: [
      ['authorized action succeeded', C.okLight],
      ['expected rejection, reason decoded', C.okLight],
      ['unexpected success', C.mismatchLight],
      ['inconclusive', C.inconclusiveLight],
    ],
  },
  {
    n: '03',
    title: 'Role verification',
    q: 'Is this a verified bounded role?',
    outcomes: [
      ['verified within scope', C.okLight],
      ['not verified', C.slateLight],
    ],
  },
] as const;

const Pillars: React.FC<{ heights: number[]; joined: number; frame: number }> = ({ heights, joined, frame }) => (
  <group position={[0, -3, 0]}>
    {heights.map((h, i) => (
      <group key={i} position={[(i - 1) * 4.4, 0, 0]}>
        <mesh position={[0, (h * 3) / 2, 0]} scale={[1, Math.max(0.001, h), 1]}>
          <boxGeometry args={[1.4, 3, 1.4]} />
          <meshStandardMaterial
            color={i === 2 ? C.ok : C.navy}
            emissive={i === 2 ? C.ok : C.signal}
            emissiveIntensity={0.25 + 0.5 * joined}
            metalness={0.4}
            roughness={0.35}
          />
        </mesh>
      </group>
    ))}
    <mesh position={[0, 3.2, 0]} scale={[Math.max(0.001, joined), 1, 1]}>
      <boxGeometry args={[9.4, 0.12, 0.12]} />
      <meshBasicMaterial color={C.okLight} />
    </mesh>
    <mesh position={[0, 4.6, 0]} rotation={[Math.PI / 2, 0, frame * 0.01]} scale={Math.max(0.001, joined)}>
      <torusGeometry args={[1.2, 0.05, 12, 80]} />
      <meshBasicMaterial color={C.okLight} />
    </mesh>
  </group>
);

export const UnderstandScene: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useSceneFade();
  const one = useCueSpring('one', -4);
  const two = useCueSpring('two', -4);
  const three = useCueSpring('three', -4);
  const and = useCueSpring('and');
  const scope = useCueSpring('scope');
  const outside = useCueSpring('outside');
  const ons = [one, two, three];

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={{ position: [0, 3 + and * 1.5, 16 - and * 2], target: [0, 0, 0] }}>
        <Field seed={31} />
        <Pillars heights={ons} joined={and} frame={frame} />
      </Stage3D>
      <Kicker n="03" label="Three separate findings" />
      <div style={{ position: 'absolute', left: 120, top: 120, width: 1680, display: 'flex', gap: 30, fontFamily: FONT.sans }}>
        {FINDINGS.map((f, i) => (
          <div
            key={f.n}
            style={{
              flex: 1,
              padding: '20px 24px',
              borderRadius: 14,
              background: 'rgba(16,43,70,0.9)',
              borderTop: `5px solid ${i === 2 ? C.okLight : C.signalLight}`,
              color: '#fff',
              opacity: ons[i],
              transform: `translateY(${(1 - ons[i]) * 40}px)`,
            }}
          >
            <div style={{ fontSize: 22, letterSpacing: '0.1em', color: C.slateLight, fontWeight: 600 }}>
              {f.n} {f.title.toUpperCase()}
            </div>
            <div style={{ fontSize: 30, fontWeight: 600, marginTop: 8, lineHeight: 1.2 }}>{f.q}</div>
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {f.outcomes.map(([o, col]) => (
                <div key={o} style={{ fontSize: 23, color: col }}>
                  ● {o}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 120,
          top: 560,
          width: 1680,
          padding: '18px 26px',
          borderRadius: 14,
          background: 'rgba(21,112,79,0.9)',
          color: '#fff',
          fontFamily: FONT.sans,
          fontSize: 29,
          fontWeight: 600,
          opacity: and,
          transform: `scale(${0.96 + 0.04 * and})`,
          boxSizing: 'border-box',
        }}
      >
        Verified within scope = matches preset · AND every required control has its expected outcome with an
        established reason · AND the scope checks are done
      </div>
      <div
        style={{
          position: 'absolute',
          left: 120,
          top: 690,
          width: 1680,
          display: 'flex',
          gap: 24,
          fontFamily: FONT.sans,
          fontSize: 27,
          color: '#fff',
        }}
      >
        <div style={{ opacity: scope, padding: '12px 22px', borderRadius: 999, border: `2px solid ${C.signalLight}` }}>
          One role · one block · not wallet-wide
        </div>
        <div style={{ opacity: outside, padding: '12px 22px', borderRadius: 999, border: `2px dashed ${C.slateLight}`, color: C.slateLight }}>
          Outside the verified scope: other roles · paths Bursar does not check
        </div>
      </div>
    </AbsoluteFill>
  );
};
