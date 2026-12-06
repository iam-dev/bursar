// #57.7/#57.8: drives the real scene module for the browser checks. `?w=` sets the stage width (the
// width measured on the production page), `?fail=1` makes the start fail after the renderer exists.
import "../src/styles.css";
import "../src/hero/hero.css";
import { createHero, LOOP, type HeroHandle } from "../src/hero/scene.js";

type Box = { name: string; x: number; y: number; w: number; h: number };
const q = new URLSearchParams(location.search);
const stage = document.getElementById("stage")!;
document.getElementById("box")!.style.width = `${q.get("w") ?? 800}px`;

// Record every WebGL context the page creates, to check they are released after a failed start.
const contexts: WebGLRenderingContext[] = [];
const getContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
  const c = getContext.apply(this, args);
  if (c && "isContextLost" in c) contexts.push(c as WebGLRenderingContext);
  return c;
} as typeof getContext;

function labels(): Box[] {
  return [...stage.querySelectorAll<HTMLElement>(".h3-tag, .h3-cap")]
    .filter((el) => getComputedStyle(el).display !== "none" && Number(getComputedStyle(el).opacity) > 0.5 && el.textContent!.trim() !== "")
    .map((el) => { const r = el.getBoundingClientRect(); return { name: el.textContent!.trim().slice(0, 30), x: r.x, y: r.y, w: r.width, h: r.height }; });
}
function problems(): string[] {
  const s = stage.getBoundingClientRect(), ls = labels(), out: string[] = [];
  for (const b of ls) if (b.x < s.x - 1 || b.y < s.y - 1 || b.x + b.w > s.right + 1 || b.y + b.h > s.bottom + 1) out.push(`outside: ${b.name}`);
  for (let i = 0; i < ls.length; i++)
    for (let j = i + 1; j < ls.length; j++) {
      const a = ls[i]!, b = ls[j]!;
      if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) out.push(`overlap: ${a.name} / ${b.name}`);
    }
  return out;
}

let handle: HeroHandle | null = null;
let error: string | null = null;
if (q.get("fail") === "1") window.ResizeObserver = class { constructor() { throw new Error("start failed on purpose"); } } as unknown as typeof ResizeObserver;
try {
  handle = createHero(stage, { still: false, instant: true, onFail: () => {} });
} catch (e) {
  error = (e as Error).message;
}

Object.assign(window, {
  heroHarness: {
    error,
    /** Steps the whole loop; returns each problem with the first time it was seen. */
    sweep(step: number) {
      const seen = new Map<string, number>();
      for (let t = 0; t < LOOP; t += step) {
        handle!.renderAt(t);
        for (const p of problems()) if (!seen.has(p)) seen.set(p, Math.round(t * 10) / 10);
      }
      return [...seen].map(([p, t]) => `${p} @${t}s`);
    },
    /** Texts visible at `t`, to confirm the states the sweep passed through. */
    visibleAt(t: number) { handle!.renderAt(t); return labels().map((b) => b.name); },
    leftovers() {
      return { canvases: stage.querySelectorAll("canvas").length, labels: stage.querySelectorAll(".h3-tag, .h3-cap").length, contexts: contexts.length, lost: contexts.every((c) => c.isContextLost()) };
    },
  },
});
