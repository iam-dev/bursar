import type { Tone } from "../model.js";

// Simple monochrome icons, always paired with a text label (brand guide: never colour alone).
export function ToneIcon({ tone }: { tone: Tone }) {
  const common = { width: 20, height: 20, viewBox: "0 0 20 20", "aria-hidden": true, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const };
  if (tone === "match")
    return (
      <svg {...common}>
        <circle cx="10" cy="10" r="8.5" />
        <path d="M6 10.5l2.5 2.5L14 7.5" />
      </svg>
    );
  if (tone === "mismatch")
    return (
      <svg {...common}>
        <circle cx="10" cy="10" r="8.5" />
        <path d="M7 7l6 6M13 7l-6 6" />
      </svg>
    );
  if (tone === "unknown")
    return (
      <svg {...common}>
        <path d="M10 2.5l8 14.5H2z" strokeLinejoin="round" />
        <path d="M10 8v4M10 14.6v.1" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="10" cy="10" r="8.5" strokeDasharray="3 3" />
      <path d="M6.5 10h7" />
    </svg>
  );
}
