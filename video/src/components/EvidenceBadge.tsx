import React from 'react';
import { C, FONT } from '../brand';

/** The evidence label shown whenever recorded or local-fork material is on screen. */
export const EvidenceBadge: React.FC<{ text: string; tone?: 'recorded' | 'fork'; opacity?: number }> = ({
  text,
  tone = 'recorded',
  opacity = 1,
}) => (
  <div
    style={{
      position: 'absolute',
      top: 36,
      right: 44,
      padding: '9px 18px',
      borderRadius: 999,
      fontFamily: FONT.sans,
      fontSize: 22,
      fontWeight: 600,
      color: tone === 'recorded' ? '#FBE3B0' : '#CFE2F7',
      background: tone === 'recorded' ? 'rgba(148,98,0,0.32)' : 'rgba(37,99,166,0.3)',
      border: `1.5px solid ${tone === 'recorded' ? C.inconclusiveLight : C.signalLight}`,
      opacity,
      letterSpacing: '0.005em',
    }}
  >
    {text}
  </div>
);

export const Kicker: React.FC<{ n: string; label: string; opacity?: number }> = ({ n, label, opacity = 1 }) => (
  <div
    style={{
      position: 'absolute',
      top: 40,
      left: 56,
      fontFamily: FONT.sans,
      fontSize: 24,
      fontWeight: 600,
      letterSpacing: '0.12em',
      textTransform: 'uppercase',
      color: C.slateLight,
      opacity,
    }}
  >
    <span style={{ color: C.signalLight }}>{n}</span> · {label}
  </div>
);

export const Pill: React.FC<{
  color: string;
  children: React.ReactNode;
  on?: number;
  size?: number;
  style?: React.CSSProperties;
}> = ({ color, children, on = 1, size = 30, style }) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 12,
      padding: `${size * 0.35}px ${size * 0.8}px`,
      borderRadius: 999,
      fontFamily: FONT.sans,
      fontWeight: 600,
      fontSize: size,
      color: '#fff',
      background: color,
      opacity: 0.25 + 0.75 * on,
      transform: `scale(${0.92 + 0.08 * on})`,
      boxShadow: on > 0.5 ? `0 0 ${30 * on}px ${color}` : 'none',
      ...style,
    }}
  >
    {children}
  </div>
);
