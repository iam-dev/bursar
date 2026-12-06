// #21.16 and #21.20: when the hero shows what, in the Test segment. Pure (no React, no CSS), so the
// scene, the sound effects and the submission check share one definition.

export const HERO_LOOP = 20;
/** The last frame before the loop's fade: the numerical result, held as a concluding shot. */
export const HERO_HOLD = 19.3;
/** Scene time at which the USDC result (chip and caption) is on screen. */
export const RESULT_T = 15;
/** The result must stay readable at least this long before the scene fades (review P1, 6 Dec). */
export const MIN_RESULT_S = 3;
/** The execution may play at most this much faster than real time to make room for the result. */
export const MAX_EXEC_RATE = 2;
/** Frames of the scene's fade-out (useSceneFade default). */
export const SCENE_FADE_FRAMES = 10;

/** Hero scene time at each agent cue (builder-approved mapping, 6 Dec). */
export const HERO_KEYS: readonly (readonly [string, number])[] = [
  ['agent', 0],
  ['plan', 3.2],
  ['rejected', 6],
  ['revised', 9],
  ['swap', 12],
];

/** Visual milestones (scene seconds) the sound effects follow. */
export const MILESTONES = {
  proposal: 3.2, // the 0.08 WETH proposal leaves the agent
  rejection: 6, // rejected in simulation (the proposal shatters, the red chip appears)
  authorization: 11, // authorized in simulation (the green chip appears)
  execution: 12, // the transaction leaves the agent toward Zodiac Roles
  settlement: RESULT_T, // +15.485792 USDC to the Safe
} as const;

/**
 * Real time after `swap`, unless that would leave the result less than MIN_RESULT_S before the scene
 * fades: then the execution plays faster, up to MAX_EXEC_RATE.
 */
export const execRate = (swap: number, end: number, fps: number): number => {
  const avail = (end - SCENE_FADE_FRAMES - swap) / fps;
  const room = avail - MIN_RESULT_S;
  const need = RESULT_T - HERO_KEYS[HERO_KEYS.length - 1][1];
  return room <= 0 ? MAX_EXEC_RATE : Math.min(MAX_EXEC_RATE, Math.max(1, need / room));
};

/** Scene time for a frame. `cueFrames` follow HERO_KEYS; `end` is the segment's last frame (same frame base). */
export const heroTime = (frame: number, cueFrames: number[], fps: number, end: number): number => {
  const swap = cueFrames[cueFrames.length - 1];
  if (frame <= cueFrames[0]) return HERO_KEYS[0][1];
  if (frame < swap) {
    const i = cueFrames.findIndex((c, k) => frame >= c && frame < cueFrames[k + 1]);
    const [a, b] = [cueFrames[i], cueFrames[i + 1]];
    return HERO_KEYS[i][1] + ((frame - a) / (b - a)) * (HERO_KEYS[i + 1][1] - HERO_KEYS[i][1]);
  }
  const r = execRate(swap, end, fps);
  const dt = (frame - swap) / fps;
  const t = HERO_KEYS[HERO_KEYS.length - 1][1] + dt * r;
  if (t <= RESULT_T) return t;
  const atResult = (RESULT_T - HERO_KEYS[HERO_KEYS.length - 1][1]) / r;
  return Math.min(HERO_HOLD, RESULT_T + (dt - atResult));
};

/** First frame at or after `from` where the scene reaches `t`. */
export const frameAt = (t: number, cueFrames: number[], fps: number, end: number): number => {
  for (let f = cueFrames[0]; f <= end; f++) if (heroTime(f, cueFrames, fps, end) >= t - 1e-9) return f;
  return end;
};

/** Seconds the result stays on screen before the scene starts to fade. */
export const resultSeconds = (cueFrames: number[], fps: number, end: number): number =>
  (end - SCENE_FADE_FRAMES - frameAt(RESULT_T, cueFrames, fps, end)) / fps;
