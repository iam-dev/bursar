import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useCurrentFrame } from 'remotion';

/** A slow-drifting field of points and a floor grid: the shared 3D backdrop. Frame-driven only. */
export const Field: React.FC<{ count?: number; color?: string; seed?: number }> = ({
  count = 420,
  color = '#7FB2EA',
  seed = 7,
}) => {
  const frame = useCurrentFrame();
  const positions = useMemo(() => {
    let s = seed;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rnd() - 0.5) * 40;
      arr[i * 3 + 1] = (rnd() - 0.3) * 18;
      arr[i * 3 + 2] = (rnd() - 0.7) * 40;
    }
    return arr;
  }, [count, seed]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return g;
  }, [positions]);
  return (
    <group>
      <points geometry={geo} rotation={[0, frame * 0.0009, 0]}>
        <pointsMaterial color={color} size={0.06} transparent opacity={0.55} sizeAttenuation />
      </points>
      <gridHelper args={[80, 80, '#1d3a57', '#11283f']} position={[0, -3.2, 0]} />
    </group>
  );
};
