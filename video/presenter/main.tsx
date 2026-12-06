import { Player, type PlayerRef } from '@remotion/player';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/fonts';
import { BursarDemo } from '../src/BursarDemo';
import { DURATION_IN_FRAMES, FPS } from '../src/timing/timing';
import { HERO_NOTES, HeroSlide } from './HeroSlide';
import { LiveDemo, resolveAppUrl } from './LiveDemo';
import { buildSteps, LAST_FRAME, liveDemoIndex } from './steps';

/**
 * Bursar click-through presentation: the demo video's scenes, advanced by the presenter.
 *
 * Next: click, →, ↓, Space, PageDown (most clickers) · Back: ←, ↑, PageUp · Home/End: first/last
 * N: speaker notes on/off · F: fullscreen · S: subtitles on/off · L: interactive demo of the app on/off
 * After the Test section a "Live hero" step shows the live #57 scene (keys 1 to 5 jump to evidence states, P plays or
 * pauses; H toggles it), then an "Interactive demo" step shows the real Bursar app (URL: ?app=, the notes field,
 * VITE_BURSAR_APP_URL, else http://localhost:5173/#/inspect); the next click returns to the slides.
 * Each step plays its animation at normal speed, then waits. Notes show what to say for the step.
 */
const LIVE_NOTES =
  'Show the real app. 1) Under "Recorded cases", click "Demo Safe as configured". 2) Read "What can this agent ' +
  'do?": WETH to USDC, 0.05 WETH, the Safe as the only recipient. 3) Point at the three results: configuration, ' +
  'execution evidence, role verification. 4) Expand one control\'s "Record" to show the decoded reason. 5) Open ' +
  'the revocation or the drift case, then "Modified: periodic refill (unsupported)" for unknown. Say that this is ' +
  'recorded local-fork evidence (Level C), not a public Base deployment ("Inspect role" reads public Base, where ' +
  'no demo Safe exists yet). Then click "Back to slides" or press →.';

const App: React.FC = () => {
  const steps = useMemo(buildSteps, []);
  const player = useRef<PlayerRef>(null);
  // index = the step that plays on the next "next"; the player rests on steps[index].stopFrame.
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [notes, setNotes] = useState(true);
  const [subtitles, setSubtitles] = useState(false);
  const target = useRef<number | null>(null);
  const liveIndex = useMemo(() => liveDemoIndex(steps), [steps]);
  const [live, setLive] = useState(false);
  const livePassed = useRef(false);
  // #21.17: the live hero slide comes first at the same step, then the interactive demo.
  const [hero, setHero] = useState(false);
  const heroPassed = useRef(false);
  const [appUrl, setAppUrl] = useState(resolveAppUrl);

  const stopOf = useCallback((i: number) => (i < steps.length ? steps[i].stopFrame : LAST_FRAME), [steps]);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => {
      if (target.current !== null && e.detail.frame >= target.current) {
        p.pause();
        p.seekTo(target.current);
        target.current = null;
        setPlaying(false);
      }
    };
    p.addEventListener('frameupdate', onFrame);
    return () => p.removeEventListener('frameupdate', onFrame);
  }, []);

  const goTo = useCallback(
    (i: number) => {
      const p = player.current;
      if (!p) return;
      const clamped = Math.max(0, Math.min(i, steps.length));
      target.current = null;
      p.pause();
      p.seekTo(stopOf(clamped));
      setPlaying(false);
      setIndex(clamped);
      setLive(false);
      setHero(false);
      livePassed.current = clamped > liveIndex;
      heroPassed.current = clamped > liveIndex;
    },
    [liveIndex, steps, stopOf],
  );

  /**
   * Open the interactive demo (F11): the player is paused first. A step interrupted mid-animation
   * is rewound to its start, so the next click after returning plays it again in full.
   */
  const openLive = useCallback(() => {
    const p = player.current;
    if (p && playing) {
      target.current = null;
      p.pause();
      const resume = Math.max(0, index - 1);
      p.seekTo(stopOf(resume));
      setIndex(resume);
      setPlaying(false);
    }
    setLive(true);
  }, [index, playing, stopOf]);

  /** Back to the slides, at the position the demo was opened from. */
  const closeLive = useCallback(() => {
    setLive(false);
    if (index === liveIndex) livePassed.current = true;
  }, [index, liveIndex]);

  const next = useCallback(() => {
    const p = player.current;
    if (!p) return;
    if (live) return closeLive();
    if (hero) {
      setHero(false);
      heroPassed.current = true;
      return openLive();
    }
    if (!playing && index === liveIndex && !heroPassed.current && !livePassed.current) return setHero(true);
    if (!playing && index === liveIndex && !livePassed.current) return openLive();
    if (playing) {
      // A second press while a step plays skips to its end.
      goTo(index);
      return;
    }
    if (index >= steps.length) return;
    p.seekTo(stopOf(index));
    target.current = stopOf(index + 1);
    setIndex(index + 1);
    setPlaying(true);
    p.play();
  }, [closeLive, goTo, hero, index, live, liveIndex, openLive, playing, steps, stopOf]);

  const back = useCallback(() => {
    if (hero) {
      setHero(false);
      heroPassed.current = false;
      return;
    }
    if (live) {
      setLive(false);
      if (index === liveIndex && !livePassed.current) setHero(true);
      return;
    }
    if (!playing && index === liveIndex && livePassed.current) {
      livePassed.current = false;
      openLive();
      return;
    }
    goTo(index - 1);
  }, [goTo, hero, index, live, liveIndex, openLive, playing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) next();
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) back();
      else if (e.key === 'Home') goTo(0);
      else if (e.key === 'End') goTo(steps.length);
      else if (e.key === 'n' || e.key === 'N') setNotes((x) => !x);
      else if (e.key === 's' || e.key === 'S') setSubtitles((x) => !x);
      else if (e.key === 'l' || e.key === 'L') (live ? closeLive() : openLive());
      else if ((e.key === 'h' || e.key === 'H') && !live && !playing) setHero((x) => !x);
      else if (e.key === 'f' || e.key === 'F') {
        // Some embeds refuse fullscreen; the presentation still works in the window.
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen().catch(() => {});
        setNotes(false);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back, closeLive, goTo, live, next, openLive, playing, steps.length]);

  const current = steps[Math.max(0, index - 1)];
  const upcoming = steps[index];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {live ? <LiveDemo url={appUrl} onBack={next} /> : null}
      {hero && !live ? <HeroSlide onNext={next} /> : null}
      <div
        style={{ flex: 1, minHeight: 0, display: live || hero ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center' }}
        onClick={next}
      >
        <Player
          ref={player}
          component={BursarDemo}
          // Always silent: the presenter speaks live, whatever the subtitle setting.
          inputProps={{ subtitles, narration: false, sfx: false, face: false }}
          durationInFrames={DURATION_IN_FRAMES}
          fps={FPS}
          compositionWidth={1920}
          compositionHeight={1080}
          style={{ width: '100%', height: '100%' }}
          controls={false}
          clickToPlay={false}
          doubleClickToFullscreen={false}
          spaceKeyToPlayOrPause={false}
          acknowledgeRemotionLicense
        />
      </div>
      {notes ? (
        <div
          style={{
            flex: '0 0 auto',
            maxHeight: '30vh',
            overflow: 'auto',
            padding: '14px 24px',
            borderTop: '1px solid #24405C',
            background: '#0B1929',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 24,
            fontSize: 17,
            lineHeight: 1.45,
          }}
        >
          <div>
            <div style={{ color: '#9DB0C4', fontSize: 13, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {live ? 'Interactive demo · recorded local-fork evidence' : hero ? 'Live hero · recorded local-fork run' : index === 0 ? 'Ready' : `Say now · step ${index} of ${steps.length} · ${current.segmentTitle}`}
            </div>
            <div style={{ marginTop: 6, fontSize: live ? 17 : 21 }}>
              {live ? LIVE_NOTES : hero ? HERO_NOTES : index === 0 ? 'Press → or click to start.' : current.say}
            </div>
          </div>
          <div style={{ color: '#9DB0C4' }}>
            <div style={{ fontSize: 13, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Next click</div>
            <div style={{ marginTop: 6 }}>
              {!live && !hero && index === liveIndex && !heroPassed.current && !livePassed.current
                ? 'Live hero: the recorded agent run in the #57 scene (keys 1 to 5 jump to evidence states), then the interactive demo.'
                : !live && index === liveIndex && !livePassed.current
                ? 'Interactive demo of the app, recorded local-fork evidence (then back to the slides).'
                : upcoming
                  ? upcoming.say
                  : 'End of the presentation.'}
            </div>
            <label style={{ display: 'block', marginTop: 10, fontSize: 13 }}>
              Interactive demo app URL:{' '}
              <input
                value={appUrl}
                onChange={(e) => {
                  setAppUrl(e.target.value);
                  try {
                    localStorage.setItem('bursar-app-url', e.target.value);
                  } catch {
                    /* storage may be unavailable */
                  }
                }}
                onKeyDown={(e) => e.stopPropagation()}
                style={{ width: 320, font: 'inherit', background: '#12263B', color: '#E8EEF4', border: '1px solid #24405C', borderRadius: 4, padding: '2px 6px' }}
              />
            </label>
            <div style={{ marginTop: 10, fontSize: 13 }}>
              → / click / clicker: next · ←: back · N: notes · F: fullscreen · S: subtitles · H: live hero (1–5, P) · L: interactive demo
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(<App />);
