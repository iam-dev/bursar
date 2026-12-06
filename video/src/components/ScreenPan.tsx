import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { C } from '../brand';

/** A camera position on a screenshot: `y` is the image pixel at the top of the viewport. */
export type PanKey = { frame: number; y: number; zoom?: number; x?: number };
/** A highlighted region, in image pixels, visible from `from` to `to` (frames, relative to the scene). */
export type Highlight = { from: number; to?: number; x: number; y: number; w: number; h: number; color?: string };

/**
 * A real app screenshot (app/e2e/screenshots, captured at device scale 2) in a window frame, panned
 * and zoomed between keyframes. Footage is never sped up: this is a still image being framed.
 */
export const ScreenPan: React.FC<{
  src: string;
  imageWidth: number;
  imageHeight: number;
  keys: PanKey[];
  width: number;
  height: number;
  highlights?: Highlight[];
  style?: React.CSSProperties;
}> = ({ src, imageWidth, imageHeight, keys, width, height, highlights = [], style }) => {
  const frame = useCurrentFrame();
  const frames = keys.map((k) => k.frame);
  const ease = { easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const interp = (vals: number[]) => (keys.length === 1 ? vals[0] : interpolate(frame, frames, vals, ease));
  const y = interp(keys.map((k) => k.y));
  const x = interp(keys.map((k) => k.x ?? 0));
  const zoom = interp(keys.map((k) => k.zoom ?? 1));
  const base = width / imageWidth;
  const scale = base * zoom;
  const maxY = imageHeight - height / scale;
  const top = Math.max(0, Math.min(y, maxY));

  return (
    <div
      style={{
        position: 'absolute',
        width,
        height,
        borderRadius: 18,
        overflow: 'hidden',
        background: '#fff',
        boxShadow: '0 30px 90px rgba(0,0,0,0.5), 0 0 0 1px rgba(127,178,234,0.25)',
        ...style,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: imageWidth,
          height: imageHeight,
          transformOrigin: '0 0',
          transform: `scale(${scale}) translate(${-x}px, ${-top}px)`,
        }}
      >
        <Img src={src} style={{ width: imageWidth, height: imageHeight, display: 'block' }} />
        {highlights.map((h, i) => {
          const on = interpolate(frame, [h.from, h.from + 8, (h.to ?? 1e9) - 8, h.to ?? 1e9], [0, 1, 1, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: h.x,
                top: h.y,
                width: h.w,
                height: h.h,
                borderRadius: 18,
                border: `${6 / scale}px solid ${h.color ?? C.signal}`,
                boxShadow: `0 0 ${40 / scale}px ${h.color ?? C.signal}`,
                opacity: on,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
