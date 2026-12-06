// #57.3: React wrapper for the live Three.js hero. The poster paints first; the scene module (and
// `three`) is fetched only here, and only where WebGL exists. Without WebGL, if the chunk fails or the
// context is lost, the existing #55 hero (`fallback`) is shown instead (D3).
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { HeroHandle } from "./scene.js";
import "./hero.css";

export const HERO_ALT =
  "Recorded run on a local fork of Base. The agent's role allows 0.05 WETH. Bursar simulates a 0.08 WETH proposal first: rejected in simulation, Roles: AllowanceExceeded. A revised 0.01 WETH swap is authorized in simulation, then executes through Zodiac Roles into the Uniswap pool: 15.485792 USDC to the Safe, 0.04 WETH of authorized input remaining.";

function webglAvailable(): boolean {
  if (typeof window === "undefined" || typeof window.WebGLRenderingContext === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    // Release the probe's context at once rather than waiting for garbage collection (review P2).
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Hero3D({ poster, label, fallback }: { poster: string; label: string; fallback: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const handle = useRef<HeroHandle | null>(null);
  const [mode, setMode] = useState<"loading" | "live" | "fallback">(() => (webglAvailable() ? "loading" : "fallback"));
  const [still] = useState(prefersReducedMotion);
  const [paused, setPaused] = useState(still);

  useEffect(() => {
    if (mode !== "loading") return;
    let cancelled = false;
    import("./scene.js")
      .then(({ createHero }) => {
        if (cancelled || !stage.current) return;
        handle.current = createHero(stage.current, { still, onFail: () => { handle.current = null; setMode("fallback"); } });
        setMode("live");
      })
      .catch(() => { if (!cancelled) setMode("fallback"); });
    return () => {
      cancelled = true;
    };
  }, [mode, still]);

  // Dispose the scene, its GPU resources and listeners on unmount.
  useEffect(() => () => { handle.current?.dispose(); handle.current = null; }, []);

  useEffect(() => { handle.current?.setPaused(paused); }, [paused]);

  if (mode === "fallback") return <>{fallback}</>;
  return (
    <figure className="hero hero3d" data-testid="hero-3d">
      <div ref={stage} className="h3-stage" role="img" aria-label={HERO_ALT}>
        {mode === "loading" && <img src={poster} alt="" data-testid="hero-3d-poster" />}
      </div>
      <figcaption className="help">
        <span data-testid="hero-label">{label}</span>
        {!still && mode === "live" && (
          <button type="button" className="hero-toggle" onClick={() => setPaused((p) => !p)} aria-pressed={paused} data-testid="hero-toggle">
            {paused ? "Play animation" : "Pause animation"}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
