import React, { createContext, useContext } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { cueFrame } from './timing/timing';

type SceneInfo = { segmentId: string; startFrame: number; endFrame: number };
const SceneContext = createContext<SceneInfo | null>(null);

export const SceneProvider: React.FC<SceneInfo & { children: React.ReactNode }> = ({ children, ...info }) => (
  <SceneContext.Provider value={info}>{children}</SceneContext.Provider>
);

export const useScene = (): SceneInfo => {
  const s = useContext(SceneContext);
  if (!s) throw new Error('useScene outside a scene');
  return s;
};

/** Frame (relative to the scene) at which a cue word is spoken. */
export const useCue = (cue: string): number => {
  const { segmentId, startFrame } = useScene();
  return cueFrame(segmentId, cue) - startFrame;
};

/** 0 → 1 spring that starts when the cue word is spoken (offset in frames, may be negative). */
export const useCueSpring = (cue: string, offset = 0, damping = 200): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const at = useCue(cue) + offset;
  return spring({ frame: frame - at, fps, config: { damping } });
};

/** 1 → 0 at the end of the scene, 0 → 1 at its start: a short cross-fade between scenes. */
export const useSceneFade = (frames = 10, fadeOut = true): number => {
  const frame = useCurrentFrame();
  const { startFrame, endFrame } = useScene();
  const len = endFrame - startFrame;
  return interpolate(frame, [0, frames, len - frames, len], [0, 1, 1, fadeOut ? 0 : 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
};
