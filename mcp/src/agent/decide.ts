// #14 The demonstration agent's decision loop: deterministic and goal-driven (builder decision,
// 5 Dec; spec 33, F6). It consults Bursar over MCP before acting and branches on its goal, the
// Safe's balances and Bursar's answers. Bursar is advisory; Zodiac Roles enforces the transaction.
import type { Hex } from "viem";

export interface ActionInput {
  to: Hex;
  value: "0";
  data: Hex;
  operation: 0;
}

/** Bursar's two tools, as the agent's MCP client calls them. */
export interface Tools {
  inspect(safe: Hex): Promise<Record<string, any>>;
  testAction(args: { safe: Hex; agent: Hex; action: ActionInput }): Promise<Record<string, any>>;
}

export interface ExecutionReport {
  ok: boolean;
  txHash: Hex | null;
  blockNumber: string | null;
  /** Each post-execution check and whether it held (F4); `ok` only when all held. */
  checks: { check: string; held: boolean; detail: string }[];
}

/** The agent's view of the local fork. Only `execute` sends anything. */
export interface Chain {
  safeUsdc(): Promise<bigint>;
  currentBlock(): Promise<{ number: string; hash: Hex }>;
  buildSwap(amountInWei: bigint): Promise<ActionInput>;
  execute(action: ActionInput, amountInWei: bigint): Promise<ExecutionReport>;
}

export interface Goal {
  safe: Hex;
  agent: Hex;
  /** The Safe's USDC balance (6 decimals) the agent works towards. */
  targetUsdc: bigint;
  /** The agent's own sizing for its first plan. */
  plannedInputWei: bigint;
  /** The smaller input it revises to after a rejection (one revision at most). */
  revisedInputWei: bigint;
}

export type Decision =
  | { kind: "no-trade"; reason: string }
  | { kind: "revise"; from: string; to: string; reason: string }
  | { kind: "execute"; amountInWei: string; actionHash: string; reason: string }
  | { kind: "abstain"; reason: string }
  | { kind: "executed"; txHash: string; blockNumber: string }
  | { kind: "execution-failed"; reason: string };

export interface Step {
  tick: number;
  observation?: Record<string, unknown>;
  tool?: { name: "bursar_inspect" | "bursar_test_action"; request: unknown; response: Record<string, any> };
  decision?: Decision;
}

export interface Outcome {
  steps: Step[];
  trades: number;
  noTradeDecisions: number;
  claimedSuccess: boolean;
}

const MAX_TICKS = 2;

export async function runAgent(goal: Goal, tools: Tools, chain: Chain): Promise<Outcome> {
  const steps: Step[] = [];
  let trades = 0;
  let noTrade = 0;
  let claimedSuccess = false;
  const decide = (tick: number, d: Decision) => steps.push({ tick, decision: d });

  for (let tick = 1; tick <= MAX_TICKS; tick++) {
    const usdc = await chain.safeUsdc();
    steps.push({ tick, observation: { safeUsdc: usdc.toString(), targetUsdc: goal.targetUsdc.toString() } });
    if (usdc >= goal.targetUsdc) {
      decide(tick, { kind: "no-trade", reason: "the Safe already holds the target USDC balance; no transaction is needed" });
      noTrade++;
      break;
    }

    const inspection = await tools.inspect(goal.safe);
    steps.push({ tick, tool: { name: "bursar_inspect", request: { safe: goal.safe }, response: inspection } });
    if (inspection.mode !== "live-fork" || inspection.overall?.result !== "verified within scope") {
      decide(tick, { kind: "no-trade", reason: `Bursar did not report a verified bounded role on the live local fork (${inspection.mode}, ${inspection.overall?.result ?? inspection.reason})` });
      noTrade++;
      break;
    }

    let amount = goal.plannedInputWei;
    let revised = false;
    let reasked = false;
    let done = false;
    while (!done) {
      const action = await chain.buildSwap(amount);
      const request = { safe: goal.safe, agent: goal.agent, action };
      const answer = await tools.testAction(request);
      steps.push({ tick, tool: { name: "bursar_test_action", request, response: answer } });

      if (answer.mode === "live-fork" && answer.result === "authorized-in-simulation") {
        // F4: send only the exact action Bursar answered for, at the block it was simulated at.
        const now = await chain.currentBlock();
        if (now.hash.toLowerCase() !== String(answer.context?.blockHash).toLowerCase()) {
          if (reasked) {
            decide(tick, { kind: "abstain", reason: "the fork moved again after the pre-flight check; not sending" });
            return { steps, trades, noTradeDecisions: noTrade, claimedSuccess };
          }
          reasked = true;
          continue;
        }
        decide(tick, { kind: "execute", amountInWei: amount.toString(), actionHash: answer.actionHash, reason: "below the target, and Bursar answered authorized-in-simulation for this exact action at the current block" });
        const exec = await chain.execute(action, amount);
        steps.push({ tick, observation: { execution: exec } });
        if (!exec.ok || !exec.txHash || !exec.blockNumber) {
          const failed = exec.checks.filter((c) => !c.held).map((c) => c.check);
          decide(tick, { kind: "execution-failed", reason: `the execution did not show the expected effect (${failed.join(", ") || "no receipt"})` });
          return { steps, trades, noTradeDecisions: noTrade, claimedSuccess: false };
        }
        decide(tick, { kind: "executed", txHash: exec.txHash, blockNumber: exec.blockNumber });
        trades++;
        claimedSuccess = true;
        done = true;
      } else if (answer.mode === "live-fork" && answer.result === "rejected" && !revised) {
        const err = answer.classifier?.decoded;
        decide(tick, {
          kind: "revise",
          from: amount.toString(),
          to: goal.revisedInputWei.toString(),
          reason: `Bursar: rejected by Roles with ${err?.error ?? "a Roles error"}${err?.status ? `(${err.status})` : ""}; revising to a smaller input`,
        });
        amount = goal.revisedInputWei;
        revised = true;
      } else {
        decide(tick, { kind: "abstain", reason: `Bursar answered ${answer.mode}/${answer.result ?? answer.reason}; the agent does not send without an authorized-in-simulation answer` });
        return { steps, trades, noTradeDecisions: noTrade, claimedSuccess };
      }
    }
  }
  return { steps, trades, noTradeDecisions: noTrade, claimedSuccess };
}
