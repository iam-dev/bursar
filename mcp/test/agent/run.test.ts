// #14 (G1 to G5): the agent consults Bursar over MCP, is rejected for 0.08 WETH, revises to
// 0.01 WETH, executes that exact action on the local fork through Roles, then decides not to
// trade. Writes the transcript (BURSAR_AGENT_OUT, default evidence/agent-transcript.json).
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { parseEther } from "viem";
import { expect, inject, it } from "vitest";
import { L } from "../../../inspector/src/literals.js";
import { readFixtures } from "../../../inspector/test/fixtures.js";
import { connect, mcpTools } from "../../src/agent/client.js";
import { forkChain } from "../../src/agent/chain.js";
import { runAgent } from "../../src/agent/decide.js";

it("the agent consults Bursar, revises after a rejection, makes one swap and one no-trade decision", async () => {
  const url = inject("rpcUrl");
  const d = readFixtures().demo!;
  const f = { ...d, roleKey: L.preset.roleKey };
  const { chain } = await forkChain(url, f);
  const startUsdc = await chain.safeUsdc();
  const goal = { chainId: L.chainId, safe: d.safe, agent: d.agent, roles: d.roles, roleKey: L.preset.roleKey, targetUsdc: startUsdc + 10_000_000n, plannedInputWei: parseEther("0.08"), revisedInputWei: parseEther("0.01") };
  const client = await connect({ BURSAR_MCP_FORK_RPC: url });
  try {
    const outcome = await runAgent(goal, mcpTools(client), chain);
    const decisions = outcome.steps.flatMap((s) => (s.decision ? [s.decision] : []));
    const tools = outcome.steps.flatMap((s) => (s.tool ? [s.tool] : []));
    const transcript = {
      kind: "local-fork-agent-run",
      network: "local-fork",
      note: "A local anvil fork of Base; not public Base. The agent consulted Bursar (opt-in pre-flight evidence); Zodiac Roles enforced the transaction.",
      commit: execSync("git rev-parse HEAD").toString().trim(),
      upstreamForkBlock: String(L.pinnedBlock),
      recordedAt: new Date().toISOString(),
      decisionMaker: "deterministic, goal-driven rule (mcp/src/agent/decide.ts); no language model",
      goal: { chainId: goal.chainId, safe: goal.safe, agent: goal.agent, roles: goal.roles, roleKey: goal.roleKey, startUsdc: startUsdc.toString(), targetUsdc: goal.targetUsdc.toString(), plannedInputWei: goal.plannedInputWei.toString(), revisedInputWei: goal.revisedInputWei.toString() },
      outcome: { trades: outcome.trades, noTradeDecisions: outcome.noTradeDecisions, claimedSuccess: outcome.claimedSuccess },
      steps: outcome.steps,
    };
    writeFileSync(process.env.BURSAR_AGENT_OUT ?? new URL("../../evidence/agent-transcript.json", import.meta.url), `${JSON.stringify(transcript, null, 2)}\n`);

    // G1: consulted Bursar over MCP before acting.
    expect(tools[0]?.name).toBe("bursar_inspect");
    expect(tools[0]?.response).toMatchObject({ mode: "live-fork", overall: { result: "verified within scope" } });
    // G2: decoded rejection for the overstepping plan, then a revised plan.
    expect(tools[1]?.response).toMatchObject({ mode: "live-fork", result: "rejected", classifier: { decoded: { error: "ConditionViolation", status: "AllowanceExceeded" } } });
    expect(decisions.map((x) => x.kind)).toEqual(["revise", "execute", "executed", "no-trade"]);
    // G3: the exact simulated action executed, with its effects checked.
    expect(tools[2]?.response).toMatchObject({ mode: "live-fork", result: "authorized-in-simulation" });
    expect(decisions[1]).toMatchObject({ kind: "execute", actionHash: tools[2]?.response.actionHash });
    const exec = outcome.steps.find((s) => s.observation?.execution)!.observation!.execution as { checks: { held: boolean }[] };
    expect(exec.checks.every((c) => c.held)).toBe(true);
    // G4: one no-trade decision, no further tool call or transaction.
    expect(outcome).toMatchObject({ trades: 1, noTradeDecisions: 1, claimedSuccess: true });
    expect(tools).toHaveLength(3);
  } finally {
    await client.close();
  }
});
