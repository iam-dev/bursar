import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { C } from './brand';
import { Subtitles } from './components/Subtitles';
import { SceneProvider } from './scene-context';
import { SEGMENTS, type SceneId } from './script/segments';
import { SEGMENT_WINDOWS, TIMING, TIMING_WARNING } from './timing/timing';
import { ProblemScene } from './scenes/ProblemScene';
import { InspectScene } from './scenes/InspectScene';
import { TestScene } from './scenes/TestScene';
import { UnderstandScene } from './scenes/UnderstandScene';
import { ChangeScene } from './scenes/ChangeScene';
import { CloseScene } from './scenes/CloseScene';

const SCENES: Record<SceneId, React.FC> = {
  problem: ProblemScene,
  inspect: InspectScene,
  test: TestScene,
  understand: UnderstandScene,
  change: ChangeScene,
  close: CloseScene,
};

if (TIMING_WARNING) console.warn(TIMING_WARNING);

/** Subtitles and narration are independent: the live presenter shows subtitles on request but is always silent. */
export type BursarDemoProps = { subtitles?: boolean; narration?: boolean };

export const BursarDemo: React.FC<BursarDemoProps> = ({ subtitles = true, narration = true }) => (
  <AbsoluteFill style={{ background: C.deep }}>
    {SEGMENT_WINDOWS.map((w, i) => {
      const Scene = SCENES[SEGMENTS[i].scene];
      return (
        <Sequence key={w.id} from={w.startFrame} durationInFrames={w.endFrame - w.startFrame} name={SEGMENTS[i].title}>
          <SceneProvider segmentId={w.id} startFrame={w.startFrame} endFrame={w.endFrame}>
            <Scene />
          </SceneProvider>
        </Sequence>
      );
    })}
    {subtitles ? <Subtitles /> : null}
    {narration && TIMING.audioFile ? <Audio src={staticFile(TIMING.audioFile)} /> : null}
  </AbsoluteFill>
);
