import React from 'react';
import { OffthreadVideo, staticFile } from 'remotion';
import { C } from '../brand';

/** Size and margin of the presenter's face circle; subtitles narrow to keep clear of it. */
export const FACE_SIZE = 200;
export const FACE_MARGIN = 40;

/**
 * The builder's camera, from the same recording as the narration (so it is in sync by construction),
 * as a small circle in the bottom-right corner. Muted: the sound comes from the narration track.
 */
export const FaceCam: React.FC<{ file: string }> = ({ file }) => (
  <div
    style={{
      position: 'absolute',
      right: FACE_MARGIN,
      bottom: FACE_MARGIN,
      width: FACE_SIZE,
      height: FACE_SIZE,
      borderRadius: '50%',
      overflow: 'hidden',
      border: `4px solid ${C.signalLight}`,
      boxShadow: '0 12px 36px rgba(0,0,0,0.45)',
      background: C.deep,
    }}
  >
    <OffthreadVideo muted src={staticFile(file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </div>
);
