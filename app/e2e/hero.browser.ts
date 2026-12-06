// #57.5 (npm run e2e:hero): the live hero in a real browser (SwiftShader WebGL) against the production build: labels stay
// inside the stage and never overlap each other or the caption, at 320, 390, 768 and 1440 px, through
// a whole loop and in the reduced-motion final frame; the inspector never fetches the Three.js chunk.
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PORT = 4179;
const BASE = `http://127.0.0.1:${PORT}/`;
const SHOTS = new URL("./screenshots/hero/", import.meta.url);
let server: ChildProcess;
let browser: Browser;

beforeAll(async () => {
  server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  mkdirSync(SHOTS, { recursive: true });
});
afterAll(async () => {
  await browser?.close();
  server?.kill();
});

type Box = { name: string; x: number; y: number; w: number; h: number };
async function boxes(p: Page): Promise<{ stage: Box; labels: Box[] }> {
  return p.evaluate(() => {
    const st = document.querySelector(".h3-stage")!.getBoundingClientRect();
    const labels = [...document.querySelectorAll<HTMLElement>(".h3-tag, .h3-cap")]
      .filter((el) => getComputedStyle(el).display !== "none" && Number(getComputedStyle(el).opacity) > 0.5 && el.textContent!.trim() !== "")
      .map((el) => { const r = el.getBoundingClientRect(); return { name: el.textContent!.trim().slice(0, 30), x: r.x, y: r.y, w: r.width, h: r.height }; });
    return { stage: { name: "stage", x: st.x, y: st.y, w: st.width, h: st.height }, labels };
  });
}
function problems({ stage, labels }: { stage: Box; labels: Box[] }): string[] {
  const out: string[] = [];
  for (const b of labels)
    if (b.x < stage.x - 1 || b.y < stage.y - 1 || b.x + b.w > stage.x + stage.w + 1 || b.y + b.h > stage.y + stage.h + 1) out.push(`outside: ${b.name}`);
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i]!, b = labels[j]!;
      if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) out.push(`overlap: ${a.name} / ${b.name}`);
    }
  return out;
}

describe.each([320, 390, 768, 1440])("front page hero at %i px", (width) => {
  it("runs live, and over one 20 s loop no label leaves the stage or overlaps another", async () => {
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(BASE);
    await p.waitForSelector(".h3-stage canvas", { timeout: 20_000 });
    await p.locator(".h3-stage").scrollIntoViewIfNeeded();
    const found = new Set<string>();
    for (let s = 0; s < 21; s++) {
      for (const x of problems(await boxes(p))) found.add(x);
      if (s === 7 || s === 16) await p.locator(".h3-stage").screenshot({ path: new URL(`live-${width}-${s}s.png`, SHOTS).pathname });
      await p.waitForTimeout(1000);
    }
    expect(errors).toEqual([]);
    expect([...found]).toEqual([]);
    await p.close();
  });

  it("under reduced motion shows the still final frame with clean labels and no toggle", async () => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.goto(BASE);
    await p.waitForSelector(".h3-stage canvas", { timeout: 20_000 });
    await p.waitForTimeout(500);
    const b = await boxes(p);
    expect(problems(b)).toEqual([]);
    expect(b.labels.map((l) => l.name).join(" | ")).toContain("+15.485792 USDC");
    expect(await p.locator("[data-testid=hero-toggle]").count()).toBe(0);
    await p.locator(".h3-stage").screenshot({ path: new URL(`still-${width}.png`, SHOTS).pathname });
    await ctx.close();
  });
});

describe("chunk isolation", () => {
  it("the inspector routes never fetch the Three.js chunk; the front page does", async () => {
    for (const [hash, expectScene] of [["#/inspect", false], ["#/inspect/example", false], ["", true]] as const) {
      const p = await browser.newPage();
      const scripts: string[] = [];
      p.on("request", (r) => { if (r.resourceType() === "script") scripts.push(r.url()); });
      await p.goto(BASE + hash);
      await p.waitForTimeout(1500);
      expect(scripts.some((u) => /\/assets\/scene-/.test(u))).toBe(expectScene);
      await p.close();
    }
  });
});
