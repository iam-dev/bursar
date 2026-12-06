import React from 'react';

const DEFAULT_APP_URL = 'http://localhost:5173/#/inspect';

/**
 * The app URL for the interactive demo: `?app=<url>` in the presenter's address, then the URL typed in
 * the notes (kept in this browser), then VITE_BURSAR_APP_URL at build time, then the app's local
 * dev server (`cd app && npm run dev`).
 */
export const resolveAppUrl = (): string => {
  try {
    const q = new URLSearchParams(window.location.search).get('app');
    if (q) return q;
  } catch {
    /* no query string in some embeds */
  }
  try {
    const saved = localStorage.getItem('bursar-app-url');
    if (saved) return saved;
  } catch {
    /* storage may be unavailable */
  }
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_BURSAR_APP_URL;
  return env || DEFAULT_APP_URL;
};

/** The interactive demo: the real Bursar app (its evidence is recorded local-fork evidence, Level C, until #9) in the presentation, with a way out to a tab and back to the slides. */
export const LiveDemo: React.FC<{ url: string; onBack: () => void }> = ({ url, onBack }) => (
  <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: '#071321' }}>
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        padding: '10px 18px',
        borderBottom: '1px solid #24405C',
        fontSize: 15,
      }}
    >
      <b style={{ fontSize: 18 }}>Interactive demo — recorded local-fork evidence</b>
      <span style={{ color: '#9DB0C4', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url}</span>
      <span style={{ flex: 1 }} />
      <a href={url} target="_blank" rel="noreferrer" style={{ color: '#7FB2EA' }}>
        Open in a new tab
      </a>
      <button
        onClick={onBack}
        style={{
          font: 'inherit',
          fontWeight: 600,
          color: '#fff',
          background: '#2563A6',
          border: 0,
          borderRadius: 6,
          padding: '8px 14px',
          cursor: 'pointer',
        }}
      >
        Back to slides →
      </button>
    </div>
    <iframe
      title="Bursar app"
      src={url}
      style={{ flex: 1, border: 0, background: '#fff' }}
    />
    <div style={{ padding: '6px 18px', fontSize: 13, color: '#9DB0C4' }}>
      If the app does not appear here (not running, or the page refuses to be framed), use "Open in a new tab". Keys typed
      inside the app stay in the app: use "Back to slides" to continue.
    </div>
  </div>
);
