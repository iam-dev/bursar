// M2 (recorded), M5 and M7: bursar_inspect without a fork, through the stdio server.
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RECORDED } from "../../../app/src/recorded.js";
import { threeResults } from "../../src/inspect-tool.js";
import { body, connect } from "../client.js";

const rec = (id: string) => RECORDED.find((r) => r.id === id)!;
const inspectVia = async (c: Client, safe: string) => body(await c.callTool({ name: "bursar_inspect", arguments: { safe } }));

describe("bursar_inspect, recorded mode (no fork configured)", () => {
  let c: Client;
  beforeAll(async () => {
    c = await connect();
  });
  afterAll(async () => c?.close());

  it("demo: matches preset, 6/6 controls, verified within scope, labelled historical", async () => {
    const r = await inspectVia(c, rec("demo").identities.safe);
    expect(r.mode).toBe("recorded");
    expect(r.historical).toContain("not an authorization of this transaction");
    expect((r.configuration as { result: string }).result).toBe("matches preset");
    const controls = (r.executionEvidence as { controls: { reasonEstablished: boolean }[] }).controls;
    expect(controls).toHaveLength(6);
    expect(controls.every((x) => x.reasonEstablished)).toBe(true);
    expect(r.overall).toEqual({ result: "verified within scope", missing: [] });
    expect(r.block).toEqual({ number: rec("demo").result.block!.number, hash: rec("demo").result.block!.hash });
    expect(r.inspectedRole).toMatchObject({ roleKey: rec("demo").identities.roleKey, agent: rec("demo").identities.agent });
    expect(r.authorizedInput).toContain("0.05 WETH in total");
    expect((r.provenance as { commit: string }).commit).toBe(rec("demo").commit);
  });
  it("above the budget: permission mismatch, not verified, nothing described as authorized", async () => {
    const r = await inspectVia(c, rec("above-budget").identities.safe);
    expect((r.configuration as { result: string }).result).toBe("permission mismatch");
    expect((r.overall as { result: string }).result).toBe("not verified");
    expect(r.authorizedInput).toMatch(/^not established/);
  });
  it("periodic refill: unknown is returned as unknown, not verified", async () => {
    const r = await inspectVia(c, rec("periodic").identities.safe);
    expect((r.configuration as { result: string }).result).toBe("unknown");
    expect((r.overall as { result: string }).result).toBe("not verified");
  });
  it("revocation: the AFTER state, not verified", async () => {
    const r = await inspectVia(c, rec("revocation").identities.safe);
    expect((r.configuration as { result: string }).result).toBe("permission mismatch");
    expect((r.overall as { result: string }).result).toBe("not verified");
  });
  it("a Safe with no recording: unsupported (M5)", async () => {
    const r = await inspectVia(c, "0x00000000000000000000000000000000000000aa");
    expect(r).toMatchObject({ mode: "unsupported" });
  });
});

describe("a configured fork that fails the local-fork checks is unsupported, never recorded (M5, F5)", () => {
  for (const url of ["https://mainnet.base.org", "http://localhost:8545", "http://127.0.0.1:1"]) {
    it(url, async () => {
      const c = await connect({ BURSAR_MCP_FORK_RPC: url });
      try {
        const r = await inspectVia(c, rec("demo").identities.safe);
        expect(r.mode).toBe("unsupported");
        expect(String(r.reason)).toMatch(/loopback|could not be confirmed|not anvil/);
      } finally {
        await c.close();
      }
    });
  }
});

describe("F3: the three results stay separate", () => {
  it("a configuration read with execution evidence from another block is not verified", () => {
    const after = rec("after-swap");
    const r = threeResults(after.result, "recorded-local-fork", { source: "recorded-local-fork", execution: rec("demo").execution! }, null);
    expect(r.configuration.result).toBe("matches preset");
    expect(r.overall.result).toBe("not verified");
    expect(r.overall.missing.join(" ")).toMatch(/different (safe|roles|blockHash)/);
  });
  it("a live configuration result never takes recorded controls", () => {
    const r = threeResults(rec("demo").result, "local-fork", { source: "recorded-local-fork", execution: rec("demo").execution! }, null);
    expect(r.overall.result).toBe("not verified");
    expect(r.overall.missing.join(" ")).toContain("different source");
  });
  it("a matching configuration without execution evidence is not verified", () => {
    const r = threeResults(rec("demo").result, "recorded-local-fork", null, null);
    expect(r.overall.missing).toContain("no execution-test evidence");
  });
});
