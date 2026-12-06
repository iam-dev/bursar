// #57.2: every value the evidence panel shows is derived here from the recorded transcript.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EVIDENCE, EvidencePanel, TRANSCRIPT_URL } from "../src/EvidencePanel.js";

type Step = { tick: number; tool?: { name: string; response: { result?: string; classifier?: { decoded?: { error: string; status: string } } } }; decision?: Record<string, string>; observation?: { execution?: { blockNumber: string; checks: { check: string; detail: string }[] } } };
const t = JSON.parse(readFileSync(resolve(__dirname, "../../mcp/evidence/agent-transcript-d65a7e4.json"), "utf8")) as {
  network: string; upstreamForkBlock: string; decisionMaker: string; goal: { plannedInputWei: string; revisedInputWei: string; targetUsdc: string }; steps: Step[];
};
const decision = (kind: string) => t.steps.find((s) => s.decision?.kind === kind)!.decision!;
const exec = t.steps.find((s) => s.observation?.execution)!.observation!.execution!;
const check = (name: string) => exec.checks.find((c) => c.check === name)!.detail.split(" -> ");
const units = (raw: string, decimals: number, places: number) => (Number(BigInt(raw)) / 10 ** decimals).toFixed(places);
const grouped = (n: string) => Number(n).toLocaleString("en-US");

afterEach(cleanup);

describe("evidence panel bound to the recorded transcript", () => {
  it("states the local fork and both blocks", () => {
    expect(t.network).toBe("local-fork");
    expect(EVIDENCE.upstreamBlock).toBe(grouped(t.upstreamForkBlock));
    expect(EVIDENCE.executionBlock).toBe(grouped(exec.blockNumber));
    render(<EvidencePanel />);
    expect(screen.getByTestId("ev-provenance").textContent).toBe(
      `Local fork of Base · upstream block ${grouped(t.upstreamForkBlock)} · swap executed in local-fork block ${grouped(exec.blockNumber)}`,
    );
  });

  it("shows the allowance before and after, the rejected and executed inputs, the reason and the USDC received", () => {
    const [allowBefore, allowAfter] = check("role allowance consumed by the input");
    const [usdcBefore, usdcAfter] = check("Safe USDC increased");
    expect(EVIDENCE.allowance).toBe(units(allowBefore!, 18, 2));
    expect(EVIDENCE.remaining).toBe(units(allowAfter!, 18, 2));
    expect(EVIDENCE.rejected).toBe(units(t.goal.plannedInputWei, 18, 2));
    expect(decision("revise").reason).toContain(`ConditionViolation(${EVIDENCE.rejectedReason})`);
    // The simulations themselves: the planned input decoded as a Roles rejection, the revised input authorized.
    const sims = t.steps.filter((s) => s.tool?.name === "bursar_test_action").map((s) => s.tool!.response);
    expect(sims[0]!.result).toBe("rejected");
    expect(sims[0]!.classifier!.decoded).toMatchObject({ error: "ConditionViolation", status: EVIDENCE.rejectedReason });
    expect(sims[1]!.result).toBe("authorized-in-simulation");
    expect(EVIDENCE.executed).toBe(units(t.goal.revisedInputWei, 18, 2));
    expect(EVIDENCE.executed).toBe(units(decision("execute").amountInWei!, 18, 2));
    expect(EVIDENCE.received).toBe(units((BigInt(usdcAfter!) - BigInt(usdcBefore!)).toString(), 6, 6));
    render(<EvidencePanel />);
    expect(screen.getByTestId("ev-allowance").textContent).toBe(`${EVIDENCE.allowance} WETH`);
    expect(screen.getByTestId("ev-rejected").textContent).toBe(`${EVIDENCE.rejected} WETH`);
    expect(screen.getByTestId("ev-reason").textContent).toBe(`Roles: ${EVIDENCE.rejectedReason}`);
    expect(screen.getByTestId("ev-executed").textContent).toBe(`${EVIDENCE.executed} WETH`);
    expect(screen.getByTestId("ev-received").textContent).toBe(`${EVIDENCE.received} USDC`);
    expect(screen.getByTestId("ev-remaining").textContent).toBe(`${EVIDENCE.remaining} WETH`);
  });

  it("matches the transcript on the final no-trade decision and the fixed-rule agent", () => {
    expect(decision("no-trade").reason).toContain("already holds the target USDC balance");
    expect(t.decisionMaker).toContain("no language model");
    render(<EvidencePanel />);
    const text = screen.getByTestId("evidence").textContent!;
    expect(text).toContain("no further trade");
    expect(text).toContain("not a live verification");
    expect(text).toContain("not a language model");
  });

  it("links the transcript at a pinned commit, not a branch", () => {
    expect(TRANSCRIPT_URL).toMatch(/\/blob\/[0-9a-f]{40}\/mcp\/evidence\/agent-transcript-d65a7e4\.json$/);
    render(<EvidencePanel />);
    expect(screen.getByTestId("ev-transcript").getAttribute("href")).toBe(TRANSCRIPT_URL);
  });
});
