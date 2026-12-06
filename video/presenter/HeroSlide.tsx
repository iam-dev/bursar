import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createHero, type HeroHandle } from '../../app/src/hero/scene';
import '../../app/src/hero/hero.css';
import '../src/hero3d/hero3d-video.css';
import { DISCLOSURE } from '../src/hero3d/Hero3DShot';

/**
 * #21.17: the live #57 hero as a presentation slide. Keys 1 to 5 jump to the five evidence states,
 * P plays or pauses, → continues. Without WebGL, if the context is lost, or with `?offline=1`, it
 * plays the video-settings render (presenter/public/hero3d-video-1080p.mp4) from local files.
 */
export const HERO_STATES: readonly { key: string; t: number; label: string }[] = [
  { key: '1', t: 1.5, label: 'Role allowance 0.05 WETH' },
  { key: '2', t: 7, label: '0.08 WETH rejected in simulation: AllowanceExceeded' },
  { key: '3', t: 11.5, label: '0.01 WETH authorized in simulation' },
  { key: '4', t: 14.5, label: 'Executed through Zodiac Roles on the local fork' },
  { key: '5', t: 16.5, label: '+15.485792 USDC to the Safe · 0.04 WETH remaining' },
];

export const HERO_NOTES =
  'Live hero (recorded local-fork run). Keys 1 to 5 jump: 1 allowance, 2 rejected in simulation, 3 authorized ' +
  'in simulation, 4 executed through Zodiac Roles, 5 USDC received and 0.04 WETH remaining. P: play or pause. ' +
  'Say: Bursar simulates first; Zodiac Roles enforces the role during execution. Then → for the interactive demo.';

export const FALLBACK_SRC = './hero3d-video-1080p.mp4';

const webgl = (): boolean => {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
};

const offlineRequested = (): boolean => {
  try {
    return new URLSearchParams(window.location.search).get('offline') === '1';
  } catch {
    return false;
  }
};

export const HeroSlide: React.FC<{ onNext: () => void }> = ({ onNext }) => {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const hero = useRef<HeroHandle | null>(null);
  const [mode, setMode] = useState<'live' | 'video'>(() => (offlineRequested() || !webgl() ? 'video' : 'live'));
  const [paused, setPaused] = useState(false);
  const [state, setState] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 960, h: 540 });
  // Where the live scene was when WebGL failed, so the video continues from there (review P3).
  const resume = useRef<{ t: number; paused: boolean } | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  // Fit a 16:9 stage into the slide area.
  useEffect(() => {
    const el = box.current!;
    const fit = () => {
      const w = Math.min(el.clientWidth, (el.clientHeight * 16) / 9);
      setSize({ w: Math.floor(w), h: Math.floor((w * 9) / 16) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (mode !== 'live' || !stage.current) return;
    try {
      const h = createHero(stage.current, {
        still: false,
        video: true,
        onFail: () => {
          resume.current = { t: h.time(), paused: pausedRef.current };
          hero.current = null;
          setMode('video');
        },
      });
      hero.current = h;
    } catch {
      setMode('video');
      return;
    }
    return () => {
      hero.current?.dispose();
      hero.current = null;
    };
  }, [mode]);

  const jump = useCallback(
    (t: number, key: string) => {
      setState(key);
      setPaused(true);
      if (mode === 'live') hero.current?.renderAt(t);
      else if (video.current) {
        video.current.pause();
        video.current.currentTime = t;
      }
    },
    [mode],
  );

  const toggle = useCallback(() => {
    setPaused((p) => {
      const next = !p;
      if (mode === 'live') hero.current?.setPaused(next);
      else if (video.current) (next ? video.current.pause() : video.current.play().catch(() => {}));
      return next;
    });
    setState(null);
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = HERO_STATES.find((x) => x.key === e.key);
      if (s) jump(s.t, s.key);
      else if (e.key === 'p' || e.key === 'P') toggle();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [jump, toggle]);

  const current = HERO_STATES.find((s) => s.key === state);

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: '#071321' }} data-testid="hero-slide">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px', borderBottom: '1px solid #24405C', fontSize: 15, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 18 }}>Recorded agent run — Bursar simulates, Zodiac Roles enforces</b>
        <span style={{ color: '#9DB0C4' }}>{mode === 'live' ? 'live scene' : 'local video'}</span>
        <span style={{ flex: 1 }} />
        {HERO_STATES.map((s) => (
          <button key={s.key} type="button" onClick={() => jump(s.t, s.key)} title={s.label} style={btn(state === s.key)}>
            {s.key}
          </button>
        ))}
        <button type="button" onClick={toggle} style={btn(false)} data-testid="hero-slide-toggle">
          {paused ? 'Play (P)' : 'Pause (P)'}
        </button>
        <button type="button" onClick={onNext} style={btn(false)}>
          Interactive demo →
        </button>
      </div>
      <div ref={box} style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
        {mode === 'live' ? (
          <div
            ref={stage}
            className="h3-stage"
            data-testid="hero-slide-live"
            style={{ width: size.w, height: size.h, ['--h3-k' as string]: String(size.w / 960) }}
          >
            <div className="h3-disclosure">{DISCLOSURE}</div>
          </div>
        ) : (
          <video
            ref={video}
            src={FALLBACK_SRC}
            data-testid="hero-slide-video"
            autoPlay
            loop
            muted
            playsInline
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (!resume.current) return;
              v.currentTime = resume.current.t;
              if (resume.current.paused) v.pause();
              resume.current = null;
            }}
            style={{ width: size.w, height: size.h, background: '#071321' }}
          />
        )}
      </div>
      <div style={{ padding: '6px 18px 10px', color: '#9DB0C4', fontSize: 14, minHeight: 20 }} data-testid="hero-slide-state">
        {current ? `${current.key} · ${current.label}` : 'Keys 1 to 5: evidence states · P: play or pause · →: interactive demo'}
      </div>
    </div>
  );
};

const btn = (on: boolean): React.CSSProperties => ({
  font: 'inherit',
  fontSize: 14,
  padding: '4px 12px',
  borderRadius: 6,
  border: '1px solid #24405C',
  background: on ? '#2563A6' : '#12263B',
  color: '#E8EEF4',
  cursor: 'pointer',
});
