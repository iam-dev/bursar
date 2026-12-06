// M4, M5, M6: bursar_test_action without a fork (recorded exact match or unsupported), and the
// wording of every response, through the stdio server.
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RECORDED } from "../../../app/src/recorded.js";
import { body, connect } from "../client.js";

const demo = RECORDED.find((r) => r.id === "demo")!;
const rec = (id: string) => demo.execution!.records.find((r) => r.controlId === id)!;
const at = { blockNumber: String(rec("authorized-swap").simulationBlock), blockHash: rec("authorized-swap").blockHash };
const act = (id: string) => ({ to: rec(id).target, value: "0", data: rec(id).calldata, operation: 0 });
const flip = (hex: string) => hex.slice(0, -1) + (hex.endsWith("0") ? "1" : "0");

const responses: string[] = [];
/** Every string value (not the keys) of a response. */
const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(texts) : []);

describe("bursar_test_action, recorded mode (no fork configured)", () => {
  let c: Client;
  beforeAll(async () => {
    c = await connect();
  });
  afterAll(async () => c?.close());
  const call = async (args: object) => {
    const r = body(await c.callTool({ name: "bursar_test_action", arguments: { safe: demo.identities.safe, ...args } }));
    responses.push(JSON.stringify(r));
    return r;
  };

  it("an action byte-identical to the recorded authorized swap, same context and block: that record, historical", async () => {
    const r = await call({ action: act("authorized-swap"), at });
    expect(r).toMatchObject({ mode: "recorded", result: "authorized-in-simulation" });
    expect(r.historical).toContain("not an authorization of this transaction");
    expect(r.provenance).toMatchObject({ recording: "demo", control: "authorized-swap", commit: demo.commit });
    expect(r.context).toMatchObject({ safe: demo.identities.safe, roleKey: demo.identities.roleKey, agent: demo.identities.agent, blockHash: at.blockHash, source: "local-fork" });
  });
  it("the recorded over-allowance control: rejected, historical", async () => {
    const r = await call({ action: act("over-allowance"), at });
    expect(r).toMatchObject({ mode: "recorded", result: "rejected" });
  });
  it("one byte different: unsupported", async () => {
    expect((await call({ action: { ...act("authorized-swap"), data: flip(rec("authorized-swap").calldata) }, at })).mode).toBe("unsupported");
  });
  it("another block hash, another block number, or no block: unsupported", async () => {
    expect((await call({ action: act("authorized-swap"), at: { ...at, blockHash: flip(at.blockHash) } })).mode).toBe("unsupported");
    expect((await call({ action: act("authorized-swap"), at: { ...at, blockNumber: String(Number(at.blockNumber) + 1) } })).mode).toBe("unsupported");
    expect((await call({ action: act("authorized-swap") })).mode).toBe("unsupported");
  });
  it("another Safe or another agent: unsupported", async () => {
    const r = body(await c.callTool({ name: "bursar_test_action", arguments: { safe: RECORDED.find((x) => x.id === "after-swap")!.identities.safe, action: act("authorized-swap"), at } }));
    responses.push(JSON.stringify(r));
    expect(r.mode).toBe("unsupported");
    expect((await call({ action: act("authorized-swap"), at, agent: demo.identities.owner })).mode).toBe("unsupported");
  });
  it("delegatecall or a value: unsupported (M5)", async () => {
    expect((await call({ action: { ...act("authorized-swap"), operation: 1 }, at })).mode).toBe("unsupported");
    expect((await call({ action: { ...act("authorized-swap"), value: "1" }, at })).mode).toBe("unsupported");
  });
  it("malformed input is refused by the schema (M5)", async () => {
    const r = await c.callTool({ name: "bursar_test_action", arguments: { safe: demo.identities.safe, action: { to: "0x1", value: "x", data: "0xz", operation: 0 } } });
    expect(r.isError).toBe(true);
  });
  it("inspect responses join the wording check", async () => {
    for (const id of ["demo", "above-budget", "periodic"]) {
      responses.push(JSON.stringify(body(await c.callTool({ name: "bursar_inspect", arguments: { safe: RECORDED.find((x) => x.id === id)!.identities.safe } }))));
    }
  });
});

describe("wording of every response (M6)", () => {
  it("each response names its mode and says Roles enforces; none claims safety, security, guarantees or an authorization", () => {
    expect(responses.length).toBeGreaterThan(10);
    for (const r of responses) {
      const x = JSON.parse(r) as { mode: string; note: string };
      expect(["live-fork", "recorded", "unsupported"]).toContain(x.mode);
      expect(x.note).toContain("Zodiac Roles enforces");
      // The inspector's own check details quote contract names; only Bursar's own fields are checked.
      const own = texts({ ...x, configuration: undefined, executionEvidence: undefined, classifier: undefined }).join("\n");
      expect(own).not.toMatch(/\bsafe\b|[Ss]ecure|[Gg]uarantee|maximum loss|is authorized to execute/);
    }
  });
});
