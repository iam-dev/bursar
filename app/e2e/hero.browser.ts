// #57.5 and #57.7 to #57.9 (`npm run e2e:hero`): the live hero in a real browser (SwiftShader WebGL).
// - Production build (`vite preview`): live run, reduced motion, pause and resume, context loss,
//   repeated navigation, and that the inspector never fetches the Three.js chunk.
// - Scene harness (`vite` dev server, e2e/hero-harness.html, not in the build): every 0.1 s of the
//   20 s loop drawn with renderAt at the stage width measured on the production page, so the whole
//   loop is checked whatever the machine's speed; and a start that fails after the renderer exists.
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PREVIEW = "http://127.0.0.1:4179/";
const DEV = "http://127.0.0.1:4180/";
const SHOTS = new URL("./screenshots/hero/", import.meta.url);
const WIDTHS = [320, 390, 768, 1440];
const servers: ChildProcess[] = [];
let browser: Browser;

async function serve(args: string[], url: string) {
  servers.push(spawn("npx", ["vite", ...args, "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" }));
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`server at ${url} did not start`);
}

beforeAll(async () => {
  await Promise.all([serve(["preview", "--port", "4179"], PREVIEW), serve(["--port", "4180"], `${DEV}e2e/hero-harness.html`)]);
  browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  mkdirSync(SHOTS, { recursive: true });
});
afterAll(async () => {
  await browser?.close();
  for (const s of servers) s.kill();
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
async function openLive(width: number): Promise<{ p: Page; errors: string[] }> {
  const p = await browser.newPage({ viewport: { width, height: 900 } });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(PREVIEW);
  await p.waitForSelector(".h3-stage canvas", { timeout: 20_000 });
  await p.locator(".h3-stage").scrollIntoViewIfNeeded();
  return { p, errors };
}
const canvasShot = (p: Page) => p.locator(".h3-stage canvas").screenshot();

describe.each(WIDTHS)("front page hero at %i px", (width) => {
  it("runs live on the production build, with clean labels while it plays", async () => {
    const { p, errors } = await openLive(width);
    const found = new Set<string>();
    for (let s = 0; s < 6; s++) {
      for (const x of problems(await boxes(p))) found.add(x);
      await p.waitForTimeout(1000);
    }
    expect(Buffer.compare(await canvasShot(p), await (p.waitForTimeout(500).then(() => canvasShot(p))))).not.toBe(0);
    expect(errors).toEqual([]);
    expect([...found]).toEqual([]);
    await p.close();
  });

  it("every 0.1 s of the loop keeps labels inside the stage and apart (renderAt, measured stage width)", async () => {
    const { p } = await openLive(width);
    const stageWidth = await p.evaluate(() => document.querySelector(".h3-stage")!.clientWidth);
    await p.close();
    const h = await browser.newPage({ viewport: { width, height: 900 } });
    await h.goto(`${DEV}e2e/hero-harness.html?w=${stageWidth}`);
    await h.waitForFunction(() => "heroHarness" in window, null, { timeout: 30_000 });
    expect(await h.evaluate(() => (window as unknown as { heroHarness: { error: string | null } }).heroHarness.error)).toBeNull();
    const found = await h.evaluate(() => (window as unknown as { heroHarness: { sweep(s: number): string[] } }).heroHarness.sweep(0.1));
    expect(found).toEqual([]);
    const at = (t: number) => h.evaluate((x) => (window as unknown as { heroHarness: { visibleAt(t: number): string[] } }).heroHarness.visibleAt(x), t);
    expect((await at(7)).join(" | ")).toContain("Rejected in simulation");
    expect((await at(11.5)).join(" | ")).toContain("Authorized in simulation");
    expect((await at(16)).join(" | ")).toContain("+15.485792 USDC");
    await h.locator(".h3-stage").screenshot({ path: new URL(`frame-${width}-16s.png`, SHOTS).pathname });
    await h.close();
  });

  it("under reduced motion shows the still final frame with clean labels and no toggle", async () => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.goto(PREVIEW);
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

describe("behaviour in a real browser (review P3)", () => {
  it("pause stops the canvas changing and play resumes it", async () => {
    const { p, errors } = await openLive(1280);
    await p.click("[data-testid=hero-toggle]");
    expect(await p.textContent("[data-testid=hero-toggle]")).toBe("Play animation");
    await p.waitForTimeout(300); // let a frame already in flight land
    const a = await canvasShot(p);
    await p.waitForTimeout(1200);
    expect(Buffer.compare(a, await canvasShot(p))).toBe(0);
    await p.click("[data-testid=hero-toggle]");
    await p.waitForTimeout(1200);
    expect(Buffer.compare(a, await canvasShot(p))).not.toBe(0);
    expect(errors).toEqual([]);
    await p.close();
  });

  it("a lost WebGL context shows the #55 hero instead", async () => {
    const { p, errors } = await openLive(1280);
    await p.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>(".h3-stage canvas")!;
      (c.getContext("webgl2") as WebGL2RenderingContext).getExtension("WEBGL_lose_context")!.loseContext();
    });
    await p.waitForSelector("[data-testid=hero-video], [data-testid=hero-poster]", { timeout: 10_000 });
    expect(await p.locator(".h3-stage").count()).toBe(0);
    expect(await p.locator("[data-testid=cta-explore]").count()).toBe(1);
    expect(errors).toEqual([]);
    await p.close();
  });

  it("front page → inspector → front page three times leaves one canvas and no WebGL warning", async () => {
    const { p, errors } = await openLive(1280);
    const warnings: string[] = [];
    p.on("console", (m) => { if (/webgl|context/i.test(m.text())) warnings.push(m.text()); });
    for (let i = 0; i < 3; i++) {
      await p.evaluate(() => { location.hash = "#/inspect"; });
      await p.waitForSelector("text=Safe address", { timeout: 10_000 });
      expect(await p.locator("canvas").count()).toBe(0);
      await p.evaluate(() => { location.hash = "#/"; });
      await p.waitForSelector(".h3-stage canvas", { timeout: 20_000 });
    }
    await p.waitForTimeout(500);
    expect(await p.locator("canvas").count()).toBe(1);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    await p.close();
  });
});

describe("failed start (review P2)", () => {
  it("a start that fails after the renderer exists leaves no canvas, label or live context (review P2)", async () => {
    const h = await browser.newPage();
    await h.goto(`${DEV}e2e/hero-harness.html?fail=1`);
    await h.waitForFunction(() => "heroHarness" in window, null, { timeout: 30_000 });
    const r = await h.evaluate(() => {
      const hh = (window as unknown as { heroHarness: { error: string | null; leftovers(): { canvases: number; labels: number; contexts: number; lost: boolean } } }).heroHarness;
      return { error: hh.error, ...hh.leftovers() };
    });
    expect(r.error).toBe("start failed on purpose");
    expect(r).toMatchObject({ canvases: 0, labels: 0, lost: true });
    expect(r.contexts).toBeGreaterThan(0);
    await h.close();
  });
});

describe("chunk isolation", () => {
  it("the inspector routes never fetch the Three.js chunk; the front page does", async () => {
    for (const [hash, expectScene] of [["#/inspect", false], ["#/inspect/example", false], ["", true]] as const) {
      const p = await browser.newPage();
      const scripts: string[] = [];
      p.on("request", (r) => { if (r.resourceType() === "script") scripts.push(r.url()); });
      await p.goto(PREVIEW + hash);
      await p.waitForTimeout(1500);
      expect(scripts.some((u) => /\/assets\/scene-/.test(u))).toBe(expectScene);
      await p.close();
    }
  });
});
