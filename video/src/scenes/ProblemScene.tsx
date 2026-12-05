import React from 'react';
import { Color as THREE_Color } from 'three';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { C, FONT } from '../brand';
import { Field } from '../components/Field';
import { Stage3D } from '../components/Stage3D';
import { useCue, useCueSpring, useSceneFade } from '../scene-context';

/** The treasury (a vault), the agent orbiting it, and the role boundary around both. */
const Treasury: React.FC<{ frame: number; doubt: number; evidence: number }> = ({ frame, doubt, evidence }) => {
  const a = frame * 0.035;
  const agentPos: [number, number, number] = [Math.cos(a) * 2.1, 0.35 + Math.sin(a * 1.7) * 0.25, Math.sin(a) * 2.1];
  const boundaryColor = new THREE_Color(C.slateLight).lerp(new THREE_Color(C.signalLight), evidence);
  return (
    <group>
      {/* Vault */}
      <mesh rotation={[0, frame * 0.004, 0]}>
        <boxGeometry args={[1.6, 1.6, 1.6]} />
        <meshStandardMaterial color="#2A5F92" emissive={C.navy} emissiveIntensity={0.6} metalness={0.15} roughness={0.45} />
      </mesh>
      <mesh rotation={[0, frame * 0.004, 0]}>
        <boxGeometry args={[1.62, 1.62, 1.62]} />
        <meshBasicMaterial color={C.signalLight} wireframe transparent opacity={0.35} />
      </mesh>
      {/* Agent */}
      <mesh position={agentPos}>
        <sphereGeometry args={[0.22, 32, 32]} />
        <meshStandardMaterial color={C.inconclusiveLight} emissive={C.inconclusiveLight} emissiveIntensity={0.9} />
      </mesh>
      {/* Role boundary */}
      <mesh rotation={[frame * 0.002, frame * 0.003, 0]}>
        <icosahedronGeometry args={[3.1, 1]} />
        <meshBasicMaterial color={boundaryColor} wireframe transparent opacity={0.25 + 0.35 * evidence} />
      </mesh>
      {/* Conditions: rings that are hard to read */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} rotation={[frame * 0.01 * (i + 1) + i, frame * 0.013 * (2 - i), i * 0.8]} scale={0.6 + doubt * 0.4}>
          <torusGeometry args={[2.4 + i * 0.25, 0.012, 8, 120]} />
          <meshBasicMaterial color={i === 1 ? C.inconclusiveLight : C.signalLight} transparent opacity={0.6 * doubt * (1 - evidence * 0.6)} />
        </mesh>
      ))}
    </group>
  );
};

export const ProblemScene: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useSceneFade();
  const doubt = useCueSpring('question');
  const evidence = useCueSpring('evidence');
  const title = useCueSpring('title', -4);
  const titleAt = useCue('title');
  const pull = interpolate(frame, [0, titleAt + 30], [0, 1], { extrapolateRight: 'clamp' });
  const pose = {
    position: [Math.sin(frame * 0.004) * 3, 2.2 + pull * 1.2, 9 + pull * 3] as [number, number, number],
    target: [0, title * 1.2, 0] as [number, number, number],
  };
  const intro = useCueSpring('vault', -40);
  // The product is named on screen from the first seconds (review, 6 Dec), before the narration reaches it.
  const brand = interpolate(frame, [40, 60], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={pose}>
        <Field />
        <Treasury frame={frame} doubt={doubt} evidence={evidence} />
      </Stage3D>
      <AbsoluteFill style={{ justifyContent: 'flex-start', alignItems: 'flex-start', padding: '70px 90px' }}>
        <div style={{ fontFamily: FONT.sans, color: '#fff', opacity: intro * (1 - title) }}>
          <div style={{ fontSize: 26, letterSpacing: '0.14em', textTransform: 'uppercase', color: C.slateLight, fontWeight: 600 }}>
            Delegated authority
          </div>
          <div style={{ fontSize: 58, fontWeight: 600, marginTop: 10, maxWidth: 900, lineHeight: 1.1 }}>
            An AI agent with a role on a treasury
          </div>
          <div style={{ display: 'flex', gap: 28, marginTop: 26, fontSize: 26, color: C.slateLight }}>
            <span><b style={{ color: '#fff' }}>■</b> Safe treasury</span>
            <span><b style={{ color: C.inconclusiveLight }}>●</b> Agent</span>
            <span><b style={{ color: C.signalLight }}>⬡</b> Role boundary (Zodiac Roles)</span>
          </div>
        </div>
      </AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          top: 64,
          right: 80,
          textAlign: 'right',
          fontFamily: FONT.sans,
          color: '#fff',
          opacity: brand * (1 - title),
          transform: `translateY(${(1 - brand) * -12}px)`,
        }}
      >
        <div style={{ fontSize: 64, fontWeight: 700, letterSpacing: '-0.02em' }}>Bursar</div>
        <div style={{ fontSize: 26, color: C.slateLight, marginTop: -2 }}>verifies what an agent's role authorizes</div>
      </div>
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          paddingBottom: 140,
          background: `radial-gradient(ellipse 55% 45% at 50% 42%, rgba(7,19,33,${0.92 * title}) 0%, rgba(7,19,33,${0.6 * title}) 60%, rgba(7,19,33,0) 100%)`,
        }}
      >
        <div style={{ textAlign: 'center', opacity: title, transform: `translateY(${(1 - title) * 30}px)` }}>
          <div style={{ fontFamily: FONT.sans, fontSize: 168, fontWeight: 700, color: '#fff', letterSpacing: '-0.03em' }}>Bursar</div>
          <div style={{ fontFamily: FONT.sans, fontSize: 40, color: C.slateLight, marginTop: -6 }}>
            Know what your agent can do with your treasury.
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
