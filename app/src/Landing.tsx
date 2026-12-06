// #55: public front page (presentation only). The inspector is one click away at #/inspect; nothing
// here reads a chain or claims a verification. #57: the hero is a live Three.js replay of the recorded
// agent run (hero/scene.ts, loaded only here); the pre-rendered Remotion loop (video/src/HeroLoop.tsx)
// stays as its fallback. The evidence panel shows the same run as static, test-bound values.
import { useEffect, useRef, useState } from "react";
import { EvidencePanel, TRANSCRIPT_URL } from "./EvidencePanel.js";
import { PUBLIC_REGISTRY } from "../../inspector/src/registry.js";
import { Hero3D } from "./hero/Hero3D.js";

/** The narrated demo (#21), on the ETHGlobal showcase page of the submission. */
export const DEMO_VIDEO_URL: string | null = "https://ethglobal.com/showcase/bursar-cidd4";

export const INSPECT_HASH = "#/inspect";
export const EXAMPLE_HASH = "#/inspect/example";
export const HERO_LABEL = "Animation based on recorded local-fork evidence · not a live verification";

const asset = (p: string) => `${import.meta.env.BASE_URL}hero/${p}`;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The #55 hero: the fallback where WebGL or the Three.js chunk is unavailable. */
export function VideoHero() {
  const [still] = useState(prefersReducedMotion);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play?.()?.catch(() => setPaused(true));
  }, [paused]);

  const alt = "The agent's role allows 0.05 WETH. A 0.08 WETH proposal is rejected in simulation (Roles: AllowanceExceeded); a revised 0.01 WETH swap is authorized in simulation and executes through Zodiac Roles on the local fork.";
  return (
    <figure className="hero">
      {still || failed ? (
        <img src={asset("hero-poster.jpg")} alt={alt} data-testid="hero-poster" width={1280} height={720} />
      ) : (
        <video ref={video} data-testid="hero-video" poster={asset("hero-poster.jpg")} autoPlay muted loop playsInline preload="metadata" aria-label={alt}>
          <source src={asset("hero-loop.webm")} type="video/webm" />
          {/* The last source's error means no format played: show the poster instead. */}
          <source src={asset("hero-loop.mp4")} type="video/mp4" onError={() => setFailed(true)} />
        </video>
      )}
      <figcaption className="help">
        <span data-testid="hero-label">{HERO_LABEL}</span>
        {!still && !failed && (
          <button type="button" className="hero-toggle" onClick={() => setPaused((p) => !p)} aria-pressed={paused} data-testid="hero-toggle">
            {paused ? "Play animation" : "Pause animation"}
          </button>
        )}
      </figcaption>
    </figure>
  );
}

/** The deployed demonstration (#9), from the public registry: one source for the addresses. */
const DEPLOYED = PUBLIC_REGISTRY.find((r) => r.source === "public-chain");

function BasescanLink({ address }: { address: string }) {
  return (
    <a className="link mono" href={`https://basescan.org/address/${address}`} rel="noreferrer" title={address}>
      {`${address.slice(0, 6)}…${address.slice(-4)}`}
    </a>
  );
}

export function Landing() {
  return (
    <div className="page landing">
      <header className="top">
        <p className="wordmark">Bursar</p>
        <a className="link" href="https://github.com/iam-dev/bursar" rel="noreferrer">GitHub ↗</a>
      </header>
      <section className="landing-intro">
        <p className="eyebrow">Financial permission verification for autonomous agents</p>
        <h1>Verify before you delegate.</h1>
        <p className="lead">Inspect what your agent is authorized to do. Test its financial permissions before execution. Verify what the evidence supports.</p>
        <div className="cta">
          <a className="button" href={EXAMPLE_HASH} data-testid="cta-explore">Explore the recorded demo →</a>
          <a className="button secondary" href={TRANSCRIPT_URL} rel="noreferrer" data-testid="cta-evidence">View evidence</a>
          {DEMO_VIDEO_URL && (
            <a className="button secondary" href={DEMO_VIDEO_URL} rel="noreferrer" data-testid="cta-video">Watch the demo</a>
          )}
        </div>
      </section>
      <Hero3D poster={asset("hero-poster.jpg")} label={HERO_LABEL} fallback={<VideoHero />} />
      <EvidencePanel />
      <section className="pillars">
        <div>
          <h2>Inspect</h2>
          <p>Understand delegated authority: what the agent's role allows, read at a stated block.</p>
        </div>
        <div>
          <h2>Test</h2>
          <p>Establish execution evidence: an authorized swap and five attempts the role must reject, each with its decoded reason.</p>
        </div>
        <div>
          <h2>Verify</h2>
          <p>Know what the evidence supports, and what stays unknown or outside the inspected role.</p>
        </div>
      </section>
      <footer className="landing-foot help">
        Built on Safe · Zodiac Roles · Uniswap · Base. Execution tests on a local fork of Base; the demo Safe is deployed on Base mainnet for live configuration reads.{" "}
        <a className="link" href={INSPECT_HASH}>Open the inspector</a>
        {DEPLOYED && (
          <p data-testid="deployed">
            Demo Safe on Base mainnet: <BasescanLink address={DEPLOYED.safe} /> · Roles module <BasescanLink address={DEPLOYED.roles} />.
            Paste the Safe address into the inspector for a live configuration read; the execution tests are recorded on a local fork.
          </p>
        )}
      </footer>
    </div>
  );
}
