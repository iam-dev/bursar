// M3 (live-fork): bursar_test_action through the stdio server on a fresh local fork.
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { parseEther } from "viem";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { L } from "../../../inspector/src/literals.js";
import { httpRpc } from "../../../inspector/src/rpc.js";
import { readFixtures } from "../../../inspector/test/fixtures.js";
import { state } from "../../../app/record/execution.js";
import { RECORDED } from "../../../app/src/recorded.js";
import { buildSwap } from "../../src/swap.js";
import { body, connect } from "../client.js";

describe("bursar_test_action, live-fork mode", () => {
  let c: Client;
  const url = inject("rpcUrl");
  const d = readFixtures().demo!;
  const f = { ...d, roleKey: L.preset.roleKey };
  const recorded = (id: string) => RECORDED.find((r) => r.id === "demo")!.execution!.records.find((r) => r.controlId === id)!;
  beforeAll(async () => {
    c = await connect({ BURSAR_MCP_FORK_RPC: url });
  });
  afterAll(async () => c?.close());
  const test = async (action: object, extra: object = {}) =>
    body(await c.callTool({ name: "bursar_test_action", arguments: { safe: d.safe, action, ...extra } }, undefined, { timeout: 600_000 }));

  it("the authorized 0.01 WETH swap: authorized-in-simulation, state unchanged", async () => {
    const rpc = httpRpc(url);
    const before = await state(rpc, f);
    const r = await test(buildSwap(url, f, parseEther("0.01")));
    expect(r).toMatchObject({ mode: "live-fork", result: "authorized-in-simulation" });
    expect((r.classifier as { enforcementLayer: string }).enforcementLayer).toBe("none");
    expect(r.actionHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(JSON.stringify(await state(rpc, f))).toBe(JSON.stringify(before));
  });
  it("0.08 WETH, over the allowance: rejected with ConditionViolation(AllowanceExceeded)", async () => {
    const r = await test(buildSwap(url, f, parseEther("0.08")));
    expect(r.result).toBe("rejected");
    const dec = (r.classifier as { decoded: { error: string; status: string } }).decoded;
    expect([dec.error, dec.status]).toEqual(["ConditionViolation", "AllowanceExceeded"]);
    expect(JSON.stringify(r)).not.toMatch(/changedField|amountIn/);
  });
  it("the agent as recipient: rejected with ParameterNotAllowed, no field named", async () => {
    const x = recorded("changed-recipient");
    const r = await test({ to: x.target, value: "0", data: x.calldata, operation: 0 });
    expect(r.result).toBe("rejected");
    expect((r.classifier as { decoded: { status: string } }).decoded.status).toBe("ParameterNotAllowed");
    expect(String(r.explanation)).toContain("not attributed");
  });
  it("a downstream failure (a minimum output no pool can meet): inconclusive, layer downstream", async () => {
    const r = await test(buildSwap(url, f, parseEther("0.01"), 10n ** 15n));
    expect(r.result).toBe("inconclusive");
    expect((r.classifier as { enforcementLayer: string }).enforcementLayer).toBe("downstream");
  });
  it("a WETH transfer: rejected (TargetAddressNotAllowed)", async () => {
    const x = recorded("transfer");
    const r = await test({ to: x.target, value: "0", data: x.calldata, operation: 0 });
    expect(r.result).toBe("rejected");
  });
  it("unsupported: delegatecall, value, another agent, another block, unregistered Safe (M5)", async () => {
    const a = buildSwap(url, f, parseEther("0.01"));
    expect((await test({ ...a, operation: 1 })).mode).toBe("unsupported");
    expect((await test({ ...a, value: "1" })).mode).toBe("unsupported");
    expect((await test(a, { agent: d.owner })).mode).toBe("unsupported");
    expect((await test(a, { at: { blockNumber: "1", blockHash: `0x${"00".repeat(32)}` } })).mode).toBe("unsupported");
    const u = body(await c.callTool({ name: "bursar_test_action", arguments: { safe: "0x00000000000000000000000000000000000000aa", action: a } }));
    expect(u.mode).toBe("unsupported");
  });
});
