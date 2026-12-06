import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { Color } from 'three';
import { C, FONT } from '../brand';
import { Field } from '../components/Field';
import { project, Stage3D, type CameraPose } from '../components/Stage3D';
import { useCue, useCueSpring, useScene, useSceneFade } from '../scene-context';

const LAYERS = [
  { key: 'safe', name: 'Safe', role: 'holds the funds', y: -1.6, color: '#1E5A8C' },
  { key: 'roles', name: 'Zodiac Roles', role: 'enforces the permissions', y: 0, color: '#2A6FA8' },
  { key: 'uniswap', name: 'Uniswap', role: 'provides the financial action', y: 1.6, color: '#3B82C4' },
] as const;

const Slab: React.FC<{ y: number; color: string; on: number; drift: number; isRoles: boolean }> = ({
  y,
  color,
  on,
  drift,
  isRoles,
}) => {
  const c = new Color(color);
  if (isRoles) c.lerp(new Color(C.mismatch), drift * 0.7);
  return (
    <group position={[0, y - (1 - on) * 2, 0]}>
      <mesh>
        <boxGeometry args={[5.4, 0.5, 3.2]} />
        <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.35} metalness={0.2} roughness={0.45} transparent opacity={on} />
      </mesh>
      <mesh>
        <boxGeometry args={[5.44, 0.54, 3.24]} />
        <meshBasicMaterial color={C.signalLight} wireframe transparent opacity={0.35 * on} />
      </mesh>
    </group>
  );
};

export const CloseScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  // No fade at the end: the wordmark and tagline stay fully visible to the last frame (at least 3 s).
  const fade = useSceneFade(12, false);
  const { endFrame, startFrame } = useScene();
  const limits = useCueSpring('limits', -6);
  const safeAt = useCue('safe');
  const ons = [useCueSpring('safe', -4), useCueSpring('roles', -4), useCueSpring('uniswap', -4)];
  const bursar = useCueSpring('bursar');
  const mcp = useCueSpring('mcp');
  const drift = useCueSpring('changes');
  const tagline = useCueSpring('tagline', -6, 30);
  const stack = interpolate(frame, [safeAt - 12, safeAt + 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const pose: CameraPose = {
    position: [7 + Math.sin(frame * 0.006) * 1.5, 4.2 + tagline * 3, 11 + tagline * 6],
    target: [1.2, 0, 0],
  };
  const lensY = interpolate(Math.sin(frame * 0.05), [-1, 1], [-1.8, 1.8]);
  const lensColor = new Color(C.okLight).lerp(new Color(C.inconclusiveLight), drift);
  const remaining = endFrame - startFrame - frame;

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Stage3D pose={pose}>
        <Field seed={53} />
        <group visible={stack > 0.01}>
          {LAYERS.map((l, i) => (
            <Slab key={l.key} y={l.y} color={l.color} on={ons[i]} drift={drift} isRoles={l.key === 'roles'} />
          ))}
          {/* Bursar: an inspection ring that passes over every layer */}
          <mesh position={[0, lensY, 0]} rotation={[Math.PI / 2, 0, 0]} scale={Math.max(0.001, bursar)}>
            <torusGeometry args={[3.6, 0.06, 16, 120]} />
            <meshBasicMaterial color={lensColor} />
          </mesh>
          {/* MCP: operator and agent nodes connected to Bursar */}
          {[
            [5.8, -0.9, 1.2],
            [5.8, -2.7, 1.2],
          ].map((p, i) => (
            <group key={i} visible={mcp > 0.01}>
              <mesh position={p as [number, number, number]} scale={Math.max(0.001, mcp)}>
                <sphereGeometry args={[0.35, 32, 32]} />
                <meshStandardMaterial
                  color={i === 0 ? C.signalLight : C.inconclusiveLight}
                  emissive={i === 0 ? C.signalLight : C.inconclusiveLight}
                  emissiveIntensity={0.8}
                />
              </mesh>
            </group>
          ))}
        </group>
      </Stage3D>

      {/* Limits, said first and plainly */}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingBottom: 140, opacity: limits * (1 - stack) }}>
        <div
          style={{
            maxWidth: 1300,
            padding: '34px 44px',
            borderRadius: 18,
            background: 'rgba(16,43,70,0.94)',
            borderLeft: `8px solid ${C.inconclusiveLight}`,
            fontFamily: FONT.sans,
            color: '#fff',
          }}
        >
          <div style={{ fontSize: 24, letterSpacing: '0.12em', color: C.inconclusiveLight, fontWeight: 600 }}>LIMITS</div>
          <div style={{ fontSize: 40, fontWeight: 600, marginTop: 10, lineHeight: 1.25 }}>
            Bursar does not certify wallet security or protect against trading losses. Unsupported configurations remain
            unverified.
          </div>
          <div style={{ fontSize: 26, color: C.slateLight, marginTop: 14 }}>
            Evidence in this video: recorded on a local fork of Base (block 65,890,000). Not a public Base deployment.
          </div>
        </div>
      </AbsoluteFill>

      {/* Layer labels, projected from the 3D slabs */}
      <AbsoluteFill style={{ opacity: stack * (1 - tagline) }}>
        {LAYERS.map((l, i) => {
          const p = project([-2.9, l.y, 1.6], pose, width, height);
          return (
            <div
              key={l.key}
              style={{
                position: 'absolute',
                left: p.x - 520,
                top: p.y - 30,
                width: 480,
                textAlign: 'right',
                fontFamily: FONT.sans,
                color: '#fff',
                opacity: ons[i],
              }}
            >
              <div style={{ fontSize: 36, fontWeight: 700 }}>{l.name}</div>
              <div style={{ fontSize: 24, color: C.slateLight }}>{l.role}</div>
            </div>
          );
        })}
        {(() => {
          const p = project([3.6, lensY, 0], pose, width, height);
          return (
            <div
              style={{
                position: 'absolute',
                left: Math.min(p.x + 30, width - 560),
                top: 210,
                width: 520,
                fontFamily: FONT.sans,
                color: '#fff',
                opacity: bursar,
              }}
            >
              <div style={{ fontSize: 40, fontWeight: 700, color: C.okLight }}>Bursar</div>
              <div style={{ fontSize: 24, color: C.slateLight, lineHeight: 1.35 }}>
                configuration inspection · reproducible execution tests · explicit verification criteria
              </div>
              <div style={{ fontSize: 24, color: C.signalLight, marginTop: 10, opacity: mcp }}>
                for treasury operators and agents, through MCP
              </div>
              <div style={{ fontSize: 24, color: C.inconclusiveLight, marginTop: 10, opacity: drift }}>
                permissions changed → re-verify
              </div>
            </div>
          );
        })()}
      </AbsoluteFill>

      {/* MCP node labels */}
      <AbsoluteFill style={{ opacity: mcp * (1 - tagline) }}>
        {[
          { p: [5.8, -0.9, 1.2] as [number, number, number], t: 'treasury operator' },
          { p: [5.8, -2.7, 1.2] as [number, number, number], t: 'autonomous agent (MCP)' },
        ].map(({ p, t }) => {
          const q = project(p, pose, width, height);
          return (
            <div key={t} style={{ position: 'absolute', left: q.x + 34, top: q.y - 18, fontFamily: FONT.sans, fontSize: 26, color: '#fff' }}>
              {t}
            </div>
          );
        })}
      </AbsoluteFill>

      {/* Tagline */}
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          paddingBottom: 120,
          background: `rgba(7,19,33,${0.75 * tagline})`,
          opacity: tagline,
        }}
      >
        <div style={{ textAlign: 'center', fontFamily: FONT.sans, color: '#fff' }}>
          <div style={{ fontSize: 150, fontWeight: 700, letterSpacing: '-0.03em' }}>Bursar.</div>
          <div style={{ fontSize: 58, fontWeight: 500, color: C.signalLight, marginTop: -4 }}>Verify before you delegate.</div>
          <div style={{ fontSize: 24, color: C.slateLight, marginTop: 30, opacity: remaining < 40 ? 1 : 0.85 }}>
            github.com/iam-dev/bursar · ETHGlobal Agentic Markets 2026
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
