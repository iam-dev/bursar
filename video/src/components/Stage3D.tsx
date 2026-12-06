import { ThreeCanvas } from '@remotion/three';
import React, { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useVideoConfig } from 'remotion';

export type CameraPose = { position: [number, number, number]; target: [number, number, number]; fov?: number };

/** Sets the camera from props on every render; all motion comes from useCurrentFrame() upstream. */
const CameraRig: React.FC<CameraPose> = ({ position, target, fov = 40 }) => {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(...position);
    camera.lookAt(new THREE.Vector3(...target));
    if (camera instanceof THREE.PerspectiveCamera && camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });
  return null;
};

/** Projects a world point to pixels for the same camera, so DOM labels can sit on 3D objects. */
export const project = (
  point: [number, number, number],
  pose: CameraPose,
  width: number,
  height: number,
): { x: number; y: number } => {
  const cam = new THREE.PerspectiveCamera(pose.fov ?? 40, width / height, 0.1, 200);
  cam.position.set(...pose.position);
  cam.lookAt(new THREE.Vector3(...pose.target));
  cam.updateMatrixWorld();
  const v = new THREE.Vector3(...point).project(cam);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
};

export const Stage3D: React.FC<{ pose: CameraPose; children: React.ReactNode }> = ({ pose, children }) => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      style={{ position: 'absolute', inset: 0 }}
      camera={{ fov: pose.fov ?? 40, position: pose.position, near: 0.1, far: 200 }}
      gl={{ antialias: true }}
    >
      <CameraRig {...pose} />
      <color attach="background" args={['#071321']} />
      <fog attach="fog" args={['#071321', 14, 42]} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[6, 10, 8]} intensity={1.1} />
      <pointLight position={[-8, 4, -4]} intensity={30} color="#2563A6" />
      {children}
    </ThreeCanvas>
  );
};
