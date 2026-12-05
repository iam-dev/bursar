// F6, G6: the agent branches on its goal, the Safe's balances and Bursar's answers.
import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import { actionHash } from "../../src/action-hash.js";
import { type ActionInput, type Chain, type ExecutionReport, type Goal, type Tools, runAgent } from "../../src/agent/decide.js";

const B = { number: "100", hash: `0x${"11".repeat(32)}` as Hex };
const goal: Goal = {
  chainId: 8453,
  safe: "0x00000000000000000000000000000000000000aa",
  agent: "0x00000000000000000000000000000000000000bb",
  roles: "0x00000000000000000000000000000000000000cc",
  roleKey: `0x${"dd".repeat(32)}`,
  targetUsdc: 10n,
  plannedInputWei: 80n,
  revisedInputWei: 10n,
};
const verified = { mode: "live-fork", overall: { result: "verified within scope", missing: [] } };
/** An authorized-in-simulation answer about exactly `a`, in the goal's role context, at block B. */
const authorized = (a: ActionInput) => ({
  mode: "live-fork",
  result: "authorized-in-simulation",
  actionHash: actionHash({ to: a.to, value: 0n, operation: 0, data: a.data }),
  context: { chainId: 8453, safe: goal.safe, agent: goal.agent, roles: goal.roles, roleKey: goal.roleKey, blockNumber: B.number, blockHash: B.hash, source: "local-fork" },
});
const rejected = { mode: "live-fork", result: "rejected", classifier: { decoded: { error: "ConditionViolation", status: "AllowanceExceeded" } } };
const okExec: ExecutionReport = { ok: true, txHash: "0xcc", blockNumber: "101", checks: [{ check: "receipt", held: true, detail: "" }] };

function world(o: { answers: (amount: bigint, action: ActionInput) => Record<string, any>; inspect?: Record<string, any>; usdc?: bigint; exec?: ExecutionReport; blocks?: Hex[] }) {
  let usdc = o.usdc ?? 0n;
  const sent: bigint[] = [];
  const expectedBlocks: unknown[] = [];
  const asked: bigint[] = [];
  const blocks = [...(o.blocks ?? [])];
  const tools: Tools = {
    inspect: async () => o.inspect ?? verified,
    testAction: async (a) => o.answers(BigInt(a.action.data), a.action),
  };
  const chain: Chain = {
    safeUsdc: async () => usdc,
    currentBlock: async () => ({ number: B.number, hash: blocks.shift() ?? B.hash }),
    buildSwap: async (amount) => {
      asked.push(amount);
      return { to: "0x0000000000000000000000000000000000000001", value: "0", data: `0x${amount.toString(16).padStart(2, "0")}` as Hex, operation: 0 };
    },
    execute: async (_a, amount, expected) => {
      sent.push(amount);
      expectedBlocks.push(expected);
      const e = o.exec ?? okExec;
      if (e.ok) usdc += 20n;
      return e;
    },
  };
  return { tools, chain, sent, asked, expectedBlocks };
}
const kinds = (o: Awaited<ReturnType<typeof runAgent>>) => o.steps.flatMap((s) => (s.decision ? [s.decision.kind] : []));

describe("the agent's decision rule (F6)", () => {
  it("rejected → revises the plan; authorized in simulation → executes that action; then target reached → no trade", async () => {
    const w = world({ answers: (a, x) => (a > 50n ? rejected : authorized(x)) });
    const o = await runAgent(goal, w.tools, w.chain);
    expect(kinds(o)).toEqual(["revise", "execute", "executed", "no-trade"]);
    expect(w.asked).toEqual([80n, 10n]);
    expect(w.sent).toEqual([10n]);
    expect(o).toMatchObject({ trades: 1, noTradeDecisions: 1, claimedSuccess: true });
    expect(w.expectedBlocks).toEqual([B]);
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
    const w = world({ answers: (_a, x) => ({ ...authorized(x), mode: "recorded" }) });
    await runAgent(goal, w.tools, w.chain);
    expect(w.sent).toEqual([]);
  });
  it("rejected twice → one revision only, then abstains", async () => {
    const w = world({ answers: () => rejected });
    expect(kinds(await runAgent(goal, w.tools, w.chain))).toEqual(["revise", "abstain"]);
    expect(w.sent).toEqual([]);
  });
  it("target already reached → no trade, nothing asked or sent", async () => {
    const w = world({ answers: (_a, x) => authorized(x), usdc: 10n });
    const o = await runAgent(goal, w.tools, w.chain);
    expect(kinds(o)).toEqual(["no-trade"]);
    expect(o.steps.some((s) => s.tool)).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("a role that is not verified → no trade", async () => {
    const w = world({ answers: (_a, x) => authorized(x), inspect: { mode: "live-fork", overall: { result: "not verified", missing: ["x"] } } });
    expect(kinds(await runAgent(goal, w.tools, w.chain))).toEqual(["no-trade"]);
    expect(w.sent).toEqual([]);
  });
  it("execution fails → reports failure and never claims success", async () => {
    const w = world({ answers: (_a, x) => authorized(x), exec: { ok: false, txHash: "0xcc", blockNumber: "101", checks: [{ check: "Safe USDC increased", held: false, detail: "" }] } });
    const o = await runAgent(goal, w.tools, w.chain);
    expect(kinds(o)).toEqual(["execute", "execution-failed"]);
    expect(o.claimedSuccess).toBe(false);
    expect(o.trades).toBe(0);
  });
  it("F4: the fork moved after the check → asks again before sending; moved again → does not send", async () => {
    const moved = `0x${"22".repeat(32)}` as Hex;
    const w1 = world({ answers: (_a, x) => authorized(x), blocks: [moved] });
    expect(kinds(await runAgent(goal, w1.tools, w1.chain))).toEqual(["execute", "executed", "no-trade"]);
    const w2 = world({ answers: (_a, x) => authorized(x), blocks: [moved, moved] });
    expect(kinds(await runAgent(goal, w2.tools, w2.chain))).toEqual(["abstain"]);
    expect(w2.sent).toEqual([]);
  });
});

describe("the agent binds its execution to Bursar's answer (PR #49 review F2)", () => {
  const variants: [string, (x: ReturnType<typeof authorized>) => object][] = [
    ["another action hash", (x) => ({ ...x, actionHash: `0x${"ab".repeat(32)}` })],
    ["another Safe", (x) => ({ ...x, context: { ...x.context, safe: "0x00000000000000000000000000000000000000ee" } })],
    ["another agent", (x) => ({ ...x, context: { ...x.context, agent: "0x00000000000000000000000000000000000000ee" } })],
    ["another Roles module", (x) => ({ ...x, context: { ...x.context, roles: "0x00000000000000000000000000000000000000ee" } })],
    ["another role", (x) => ({ ...x, context: { ...x.context, roleKey: `0x${"ee".repeat(32)}` } })],
    ["another chain", (x) => ({ ...x, context: { ...x.context, chainId: 1 } })],
    ["a recorded source", (x) => ({ ...x, context: { ...x.context, source: "recorded-local-fork" } })],
    ["no block", (x) => ({ ...x, context: { ...x.context, blockHash: undefined } })],
  ];
  for (const [name, change] of variants) {
    it(`${name}: abstains and sends nothing`, async () => {
      const w = world({ answers: (_a, x) => change(authorized(x)) });
      const o = await runAgent(goal, w.tools, w.chain);
      expect(o.steps.flatMap((s) => (s.decision ? [s.decision.kind] : []))).toEqual(["abstain"]);
      expect(w.sent).toEqual([]);
    });
  }
  it("another block number with the same hash: asks again, then does not send", async () => {
    const w = world({ answers: (_a, x) => ({ ...authorized(x), context: { ...authorized(x).context, blockNumber: "99" } }) });
    await runAgent(goal, w.tools, w.chain);
    expect(w.sent).toEqual([]);
  });
});
