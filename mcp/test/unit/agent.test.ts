// F6, G6: the agent branches on its goal, the Safe's balances and Bursar's answers.
import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import { type Chain, type ExecutionReport, type Goal, type Tools, runAgent } from "../../src/agent/decide.js";

const B = { number: "100", hash: `0x${"11".repeat(32)}` as Hex };
const goal: Goal = { safe: "0x00000000000000000000000000000000000000aa", agent: "0x00000000000000000000000000000000000000bb", targetUsdc: 10n, plannedInputWei: 80n, revisedInputWei: 10n };
const verified = { mode: "live-fork", overall: { result: "verified within scope", missing: [] } };
const authorized = { mode: "live-fork", result: "authorized-in-simulation", actionHash: "0xab", context: { blockHash: B.hash } };
const rejected = { mode: "live-fork", result: "rejected", classifier: { decoded: { error: "ConditionViolation", status: "AllowanceExceeded" } } };
const okExec: ExecutionReport = { ok: true, txHash: "0xcc", blockNumber: "101", checks: [{ check: "receipt", held: true, detail: "" }] };

function world(o: { answers: (amount: bigint) => Record<string, any>; inspect?: Record<string, any>; usdc?: bigint; exec?: ExecutionReport; blocks?: Hex[] }) {
  let usdc = o.usdc ?? 0n;
  const sent: bigint[] = [];
  const asked: bigint[] = [];
  const blocks = [...(o.blocks ?? [])];
  const tools: Tools = {
    inspect: async () => o.inspect ?? verified,
    testAction: async (a) => o.answers(BigInt(a.action.data)),
  };
  const chain: Chain = {
    safeUsdc: async () => usdc,
    currentBlock: async () => ({ number: B.number, hash: blocks.shift() ?? B.hash }),
    buildSwap: async (amount) => {
      asked.push(amount);
      return { to: "0x0000000000000000000000000000000000000001", value: "0", data: `0x${amount.toString(16).padStart(2, "0")}` as Hex, operation: 0 };
    },
    execute: async (_a, amount) => {
      sent.push(amount);
      const e = o.exec ?? okExec;
      if (e.ok) usdc += 20n;
      return e;
    },
  };
  return { tools, chain, sent, asked };
}
const kinds = (o: Awaited<ReturnType<typeof runAgent>>) => o.steps.flatMap((s) => (s.decision ? [s.decision.kind] : []));

describe("the agent's decision rule (F6)", () => {
  it("rejected → revises the plan; authorized in simulation → executes that action; then target reached → no trade", async () => {
    const w = world({ answers: (a) => (a > 50n ? rejected : authorized) });
    const o = await runAgent(goal, w.tools, w.chain);
    expect(kinds(o)).toEqual(["revise", "execute", "executed", "no-trade"]);
    expect(w.asked).toEqual([80n, 10n]);
    expect(w.sent).toEqual([10n]);
    expect(o).toMatchObject({ trades: 1, noTradeDecisions: 1, claimedSuccess: true });
  });
  it("inconclusive → does not execute", async () => {
    const w = world({ answers: () => ({ mode: "live-fork", result: "inconclusive" }) });
    const o = await runAgent(goal, w.tools, w.chain);
    expect(kinds(o)).toEqual(["abstain"]);
    expect(w.sent).toEqual([]);
  });
  it("unsupported → does not execute", async () => {
    const w = world({ answers: () => ({ mode: "unsupported", reason: "x" }) });
    expect(kinds(await runAgent(goal, w.tools, w.chain))).toEqual(["abstain"]);
    expect(w.sent).toEqual([]);
  });
  it("a recorded authorized answer is not acted on (historical, not live)", async () => {
    const w = world({ answers: () => ({ ...authorized, mode: "recorded" }) });
    await runAgent(goal, w.tools, w.chain);
    expect(w.sent).toEqual([]);
  });
  it("rejected twice → one revision only, then abstains", async () => {
    const w = world({ answers: () => rejected });
    expect(kinds(await runAgent(goal, w.tools, w.chain))).toEqual(["revise", "abstain"]);
    expect(w.sent).toEqual([]);
  });
  it("target already reached → no trade, nothing asked or sent", async () => {
    const w = world({ answers: () => authorized, usdc: 10n });
    const o = await runAgent(goal, w.tools, w.chain);
    expect(kinds(o)).toEqual(["no-trade"]);
    expect(o.steps.some((s) => s.tool)).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("a role that is not verified → no trade", async () => {
    const w = world({ answers: () => authorized, inspect: { mode: "live-fork", overall: { result: "not verified", missing: ["x"] } } });
    expect(kinds(await runAgent(goal, w.tools, w.chain))).toEqual(["no-trade"]);
    expect(w.sent).toEqual([]);
  });
  it("execution fails → reports failure and never claims success", async () => {
    const w = world({ answers: () => authorized, exec: { ok: false, txHash: "0xcc", blockNumber: "101", checks: [{ check: "Safe USDC increased", held: false, detail: "" }] } });
    const o = await runAgent(goal, w.tools, w.chain);
    expect(kinds(o)).toEqual(["execute", "execution-failed"]);
    expect(o.claimedSuccess).toBe(false);
    expect(o.trades).toBe(0);
  });
  it("F4: the fork moved after the check → asks again before sending; moved again → does not send", async () => {
    const moved = `0x${"22".repeat(32)}` as Hex;
    const w1 = world({ answers: () => authorized, blocks: [moved] });
    expect(kinds(await runAgent(goal, w1.tools, w1.chain))).toEqual(["execute", "executed", "no-trade"]);
    const w2 = world({ answers: () => authorized, blocks: [moved, moved] });
    expect(kinds(await runAgent(goal, w2.tools, w2.chain))).toEqual(["abstain"]);
    expect(w2.sent).toEqual([]);
  });
});
