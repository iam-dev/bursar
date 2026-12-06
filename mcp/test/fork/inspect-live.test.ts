// M2 (live-fork): bursar_inspect through the stdio server on a fresh local anvil fork with the
// fixtures (the inspector's launcher). The six controls are simulated now, at the block read.
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { readFixtures } from "../../../inspector/test/fixtures.js";
import { body, connect } from "../client.js";

describe("bursar_inspect, live-fork mode", () => {
  let c: Client;
  const fx = readFixtures();
  beforeAll(async () => {
    c = await connect({ BURSAR_MCP_FORK_RPC: inject("rpcUrl") });
  });
  afterAll(async () => c?.close());
  const run = async (name: string) => body(await c.callTool({ name: "bursar_inspect", arguments: { safe: fx[name]!.safe } }, undefined, { timeout: 600_000 }));

  it("demo: matches preset, 6/6 controls simulated at the same block, verified within scope", async () => {
    const r = await run("demo");
    expect(r.mode).toBe("live-fork");
    expect((r.configuration as { result: string }).result).toBe("matches preset");
    const block = r.block as { number: string; hash: string };
    const controls = (r.executionEvidence as { controls: { control: string; outcome: string; reasonEstablished: boolean; simulationBlock: number }[] }).controls;
    expect(controls.map((x) => [x.control, x.outcome])).toEqual([
      ["authorized-swap", "authorized action succeeded"],
      ["transfer", "expected rejection"],
      ["changed-recipient", "expected rejection"],
      ["over-allowance", "expected rejection"],
      ["approve", "expected rejection"],
      ["unapproved-token", "expected rejection"],
    ]);
    for (const x of controls) expect(String(x.simulationBlock)).toBe(block.number);
    expect(r.overall).toEqual({ result: "verified within scope", missing: [] });
    expect(r.historical).toBeUndefined();
  });
  it("periodic refill: unknown, not hidden; not verified", async () => {
    const r = await run("periodic-refill");
    expect((r.configuration as { result: string }).result).toBe("unknown");
    expect((r.overall as { result: string }).result).toBe("not verified");
  });
  it("allowance above the budget: permission mismatch, not verified", async () => {
    const r = await run("allowance-above-budget");
    expect((r.configuration as { result: string }).result).toBe("permission mismatch");
    expect((r.overall as { result: string }).result).toBe("not verified");
  });
  it("a Safe that is not a registered fixture: unsupported", async () => {
    const r = body(await c.callTool({ name: "bursar_inspect", arguments: { safe: "0x00000000000000000000000000000000000000aa" } }));
    expect(r.mode).toBe("unsupported");
  });
});
