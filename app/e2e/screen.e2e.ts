import { mkdirSync } from "node:fs";
import { type Browser, type Page, chromium } from "@playwright/test";
import { type ViteDevServer, createServer } from "vite";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { httpRpc } from "../../inspector/src/rpc.js";
import { buildRegistry, readFixtures } from "../../inspector/test/fixtures.js";

const SHOTS = new URL("./screenshots/", import.meta.url);
let server: ViteDevServer;
let browser: Browser;
let base: string;
let devInit: { rpcUrl: string; registry: unknown };

beforeAll(async () => {
  const rpcUrl = inject("rpcUrl");
  const registry = await buildRegistry(httpRpc(rpcUrl));
  devInit = { rpcUrl, registry: registry.map((r) => ({ ...r, rolesCreationBlock: r.rolesCreationBlock.toString() })) };
  server = await createServer({ root: new URL("..", import.meta.url).pathname, server: { host: "127.0.0.1", port: 0, strictPort: false }, logLevel: "error" });
  await server.listen();
  base = server.resolvedUrls!.local[0]!;
  browser = await chromium.launch();
  mkdirSync(SHOTS, { recursive: true });
});

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function page(opts: { dev: boolean; offline?: boolean }): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2 });
  if (opts.dev) await p.addInitScript((d) => ((window as unknown as { __BURSAR_DEV__: unknown }).__BURSAR_DEV__ = d), devInit);
  if (opts.offline) await p.route(/^(?!http:\/\/(127\.0\.0\.1|localhost)[:/])/, (r) => r.abort());
  // #55: `/` is the front page; the inspector these tests cover is at #/inspect.
  await p.goto(new URL("#/inspect", base).href);
  return p;
}

const label = (p: Page, id: string) => p.getByTestId(`${id}-label`).textContent();

describe("recorded demonstration", () => {
  it("works with every non-local request blocked (F5)", async () => {
    const p = await page({ dev: false, offline: true });
    const external: string[] = [];
    p.on("request", (r) => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.url()) && external.push(r.url()));
    await p.getByRole("button", { name: "Load example" }).click();
    expect(await label(p, "card-configuration")).toBe("Matches preset");
    expect(await p.getByTestId("source").textContent()).toBe("Recorded local-fork evidence · not a live read");
    expect(external).toEqual([]);
    await p.screenshot({ path: new URL("recorded-demo.png", SHOTS).pathname, fullPage: true });
    await p.close();
  });

  it("#12: level C banner, execution evidence, an expanded control and the verification qualifier", async () => {
    const p = await page({ dev: false, offline: true });
    await p.getByRole("button", { name: "Load example" }).click();
    expect(await p.getByTestId("level").textContent()).toContain("Level C · Recorded local-fork evidence");
    expect(await label(p, "card-execution")).toBe("All required outcomes established");
    expect(await label(p, "card-overall")).toBe("Verified within scope");
    expect(await p.getByTestId("card-overall-qualifier").textContent()).toBe("At the recorded local-fork block only");
    expect(await p.getByTestId("card-overall-qualifier").isVisible()).toBe(true);
    const outcomes = await p.getByTestId(/^control-[a-z-]+-outcome$/).allTextContents();
    expect(outcomes).toEqual(["authorized action succeeded", ...Array(5).fill("expected rejection")]);
    await p.screenshot({ path: new URL("recorded-execution.png", SHOTS).pathname, fullPage: true });
    const over = p.getByTestId("control-over-allowance");
    await over.getByText("Record").click();
    expect(await over.textContent()).toContain("ConditionViolation(AllowanceExceeded)");
    await over.scrollIntoViewIfNeeded();
    await over.screenshot({ path: new URL("recorded-control-expanded.png", SHOTS).pathname });
    // A modified case has no execution evidence and is not verified.
    await p.getByTestId("example-above-budget").click();
    expect(await label(p, "card-execution")).toBe("Not run");
    expect(await label(p, "card-overall")).toBe("Not verified");
    await p.close();
  });
});

describe("#13 recorded revocation", () => {
  it("shows the transition on one fixture: before verified, owner transaction, after not verified with the swap rejected", async () => {
    const p = await page({ dev: false, offline: true });
    await p.getByTestId("example-revocation").click();
    expect(await p.getByTestId("level").textContent()).toContain("Level C · Recorded local-fork evidence");
    expect(await label(p, "card-configuration")).toBe("Permission mismatch");
    expect(await label(p, "card-execution")).toBe("Previously authorized swap rejected");
    expect(await label(p, "card-overall")).toBe("Not verified");
    expect(await p.getByTestId("revocation-statement").textContent()).toBe("Agent membership revoked. The underlying permission configuration remains stored.");
    expect(await p.getByTestId("revocation-before").textContent()).toContain("Verified within scope");
    expect(await p.getByTestId("revocation-transaction").textContent()).toContain("not on public Base");
    expect(await p.getByTestId("revocation-after").textContent()).toContain("rejected by Roles NoMembership");
    expect(await p.getByTestId("revocation-invalidated").textContent()).toContain("different blockHash");
    expect(await p.getByTestId("controls").count()).toBe(0);
    await p.getByTestId("revocation-transaction").locator("summary").click();
    expect(await p.getByTestId("revocation-transaction").textContent()).toContain("ExecutionSuccess");
    await p.screenshot({ path: new URL("recorded-revocation.png", SHOTS).pathname, fullPage: true });
    await p.close();
  });
});

describe("#15 recorded permission drift", () => {
  it("shows the same role before and after the owner raised the allowance: matches preset, then permission mismatch", async () => {
    const p = await page({ dev: false, offline: true });
    await p.getByTestId("example-drift").click();
    expect(await p.getByTestId("level").textContent()).toContain("Level C · Recorded local-fork evidence");
    expect(await label(p, "card-configuration")).toBe("Permission mismatch");
    expect(await label(p, "card-execution")).toBe("Not run after the change");
    expect(await label(p, "card-overall")).toBe("Not verified");
    expect(await p.getByTestId("drift-statement").textContent()).toContain("from 0.05 WETH to 0.10 WETH");
    expect(await p.getByTestId("drift-before").textContent()).toContain("Verified within scope");
    expect(await p.getByTestId("drift-transaction").textContent()).toContain("not on public Base");
    expect(await p.getByTestId("drift-after").textContent()).toContain("allowance-above-budget");
    expect(await p.getByTestId("drift-constraint").textContent()).toContain("at most 0.05 WETH");
    expect(await p.getByTestId("drift-invalidated").textContent()).toContain("different blockHash");
    expect(await p.getByTestId("controls").count()).toBe(0);
    await p.getByTestId("drift-transaction").locator("summary").click();
    expect(await p.getByTestId("drift-transaction").textContent()).toContain("ExecutionSuccess");
    await p.screenshot({ path: new URL("recorded-drift.png", SHOTS).pathname, fullPage: true });
    await p.close();
  });
});

describe("live reads in the browser on the local fork (development mode)", () => {
  const cases = [
    { fixture: "demo", config: "Matches preset", shot: "live-demo.png" },
    { fixture: "allowance-above-budget", config: "Permission mismatch", shot: "live-mismatch.png" },
    { fixture: "periodic-refill", config: "Unknown", shot: "live-unknown.png" },
  ];
  for (const c of cases) {
    it(`${c.fixture}: ${c.config}`, async () => {
      const p = await page({ dev: true });
      await p.getByLabel("Safe address on Base").fill(readFixtures()[c.fixture]!.safe);
      await p.getByRole("button", { name: "Inspect role" }).click();
      await p.getByTestId("card-configuration").waitFor({ timeout: 120_000 });
      expect(await label(p, "card-configuration")).toBe(c.config);
      expect(await p.getByTestId("source").textContent()).toMatch(/^Local fork of Base · block [\d,]+ \(development\)$/);
      expect(await label(p, "card-overall")).toBe("Not verified");
      await p.screenshot({ path: new URL(c.shot, SHOTS).pathname, fullPage: true });
      await p.close();
    });
  }

  it("typing a new address clears the previous result (F4)", async () => {
    const p = await page({ dev: true });
    await p.getByLabel("Safe address on Base").fill(readFixtures().demo!.safe);
    await p.getByRole("button", { name: "Inspect role" }).click();
    await p.getByTestId("card-configuration").waitFor({ timeout: 120_000 });
    await p.getByLabel("Safe address on Base").fill("0x1234");
    expect(await p.getByTestId("card-configuration").count()).toBe(0);
    await p.close();
  });
});
