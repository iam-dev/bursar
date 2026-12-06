// #21.15: the shared #57 hero (app/src/hero/scene.ts) in Remotion and the presenter. Each frame is
// drawn with renderAt(t): fixed camera, no pointer input, no wall clock, so a frame depends only on
// t and the stage size (amendment A1). Rendering waits for fonts, layout and the renderer.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { cancelRender, continueRender, delayRender } from 'remotion';
import { createHero, type HeroHandle } from '../../../app/src/hero/scene';
import '../../../app/src/hero/hero.css';
import './hero3d-video.css';

export { HERO_HOLD, HERO_LOOP } from './heroTiming';
export const DISCLOSURE = 'Recorded local-fork execution · Base fork block 65,890,000';

export type Hero3DShotProps = {
  /** Scene time in seconds (0 to 20). */
  t: number;
  width: number;
  height: number;
  /** Video type and paths (true), or the front page's own settings (false). */
  video?: boolean;
  /** Show the recorded local-fork disclosure inside the stage. */
  disclosure?: boolean;
  /** Skip drawing while hidden (the scene stays mounted). */
  visible?: boolean;
  style?: React.CSSProperties;
};

export const Hero3DShot: React.FC<Hero3DShotProps> = ({ t, width, height, video = true, disclosure = true, visible = true, style }) => {
  const stage = useRef<HTMLDivElement>(null);
  const hero = useRef<HeroHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [wait] = useState(() => delayRender('Three.js hero: fonts, layout and renderer'));
  const latest = useRef(t);
  latest.current = t;

  useLayoutEffect(() => {
    let alive = true;
    try {
      // `still` starts the scene paused (no animation loop), so nothing moves between frames (review P2).
      hero.current = createHero(stage.current!, {
        still: true,
        instant: true,
        video,
        onFail: () => cancelRender(new Error('Three.js hero: WebGL context lost')),
      });
    } catch (e) {
      cancelRender(e as Error);
      return;
    }
    // Fonts first (label sizes), then two animation frames so the ResizeObserver has laid out the
    // stage and the renderer has drawn once.
    document.fonts.ready.then(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!alive) return;
          // Draw the requested frame before Remotion may capture (review P2).
          hero.current?.renderAt(latest.current);
          setReady(true);
          continueRender(wait);
        }),
      ),
    );
    return () => {
      alive = false;
      hero.current?.dispose();
      hero.current = null;
    };
  }, [video, wait]);

  useLayoutEffect(() => {
    if (ready && visible) hero.current?.renderAt(t);
  }, [t, ready, visible, width, height]);

  return (
    <div
      ref={stage}
      className="h3-stage"
      style={{ width, height, ['--h3-k' as string]: String(Math.min(width / 960, height / 540)), ...style }}
    >
      {disclosure ? <div className="h3-disclosure">{DISCLOSURE}</div> : null}
    </div>
  );
};
