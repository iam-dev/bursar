import { Player, type PlayerRef } from '@remotion/player';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/fonts';
import { BursarDemo } from '../src/BursarDemo';
import { DURATION_IN_FRAMES, FPS } from '../src/timing/timing';
import { buildSteps, LAST_FRAME } from './steps';

/**
 * Bursar click-through presentation: the demo video's scenes, advanced by the presenter.
 *
 * Next: click, →, ↓, Space, PageDown (most clickers) · Back: ←, ↑, PageUp · Home/End: first/last
 * N: speaker notes on/off · F: fullscreen · S: subtitles on/off
 * Each step plays its animation at normal speed, then waits. Notes show what to say for the step.
 */
const App: React.FC = () => {
  const steps = useMemo(buildSteps, []);
  const player = useRef<PlayerRef>(null);
  // index = the step that plays on the next "next"; the player rests on steps[index].stopFrame.
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [notes, setNotes] = useState(true);
  const [subtitles, setSubtitles] = useState(false);
  const target = useRef<number | null>(null);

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
    },
    [steps, stopOf],
  );

  const next = useCallback(() => {
    const p = player.current;
    if (!p) return;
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
  }, [goTo, index, playing, steps, stopOf]);

  const back = useCallback(() => goTo(playing ? index - 1 : index - 1), [goTo, index, playing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) next();
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) back();
      else if (e.key === 'Home') goTo(0);
      else if (e.key === 'End') goTo(steps.length);
      else if (e.key === 'n' || e.key === 'N') setNotes((x) => !x);
      else if (e.key === 's' || e.key === 'S') setSubtitles((x) => !x);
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
  }, [back, goTo, next, steps.length]);

  const current = steps[Math.max(0, index - 1)];
  const upcoming = steps[index];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={next}>
        <Player
          ref={player}
          component={BursarDemo}
          // Always silent: the presenter speaks live, whatever the subtitle setting.
          inputProps={{ subtitles, narration: false }}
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
              {index === 0 ? 'Ready' : `Say now · step ${index} of ${steps.length} · ${current.segmentTitle}`}
            </div>
            <div style={{ marginTop: 6, fontSize: 21 }}>{index === 0 ? 'Press → or click to start.' : current.say}</div>
          </div>
          <div style={{ color: '#9DB0C4' }}>
            <div style={{ fontSize: 13, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Next click</div>
            <div style={{ marginTop: 6 }}>{upcoming ? upcoming.say : 'End of the presentation.'}</div>
            <div style={{ marginTop: 10, fontSize: 13 }}>
              → / click / clicker: next · ←: back · N: notes · F: fullscreen · S: subtitles
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(<App />);
