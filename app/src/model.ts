// InspectionResult -> what the screen shows (spec 11.2). Pure. Every state follows the inspector's
// `result`, check `status` and reason codes, never detail text. The summary describes the preset's
// permission only when the configuration matches it; otherwise it says it is not established.
import { type Address, formatEther } from "viem";
import { L } from "../../inspector/src/literals.js";
import type { InspectionResult } from "../../inspector/src/types.js";
import { type ControlRecord, type RecordedExecution, executionEvidence, recordCause } from "./execution.js";
import type { RecordedInspection } from "./recorded.js";
import { type ConfigurationEvidence, type EvidenceSource, type ExecutionOutcome, NAMED_CONTROLS, type OverallVerification, overallVerification } from "./verification.js";

export type Tone = "match" | "mismatch" | "unknown" | "neutral";

export interface Card {
  tone: Tone;
  label: string;
  /** Shown prominently under the label, on the card itself (spec 12, decision 3). */
  qualifier?: string;
  lines: string[];
}

/** One named control as the screen shows it: the record's own verdict, never one derived here. */
export interface ControlView {
  id: string;
  label: string;
  expected: ExecutionOutcome;
  outcome: ExecutionOutcome | "not run";
  asExpected: boolean;
  cause: string;
  record: ControlRecord | null;
}

/** Which simulation level the screen shows (issue #12): only C exists until #9. */
export interface Level {
  id: "C";
  label: string;
  detail: string;
}

export interface ScreenModel {
  source: { kind: EvidenceSource; label: string; detail: string };
  summary: { established: boolean; lines: string[] };
  configuration: Card;
  execution: Card;
  level: Level | null;
  controls: ControlView[] | null;
  overall: Card & { verification: OverallVerification };
  result: InspectionResult;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const weth = (wei: string) => `${formatEther(BigInt(wei))} WETH`;
const blockText = (r: InspectionResult) => (r.block ? `block ${Number(r.block.number).toLocaleString("en-US")}` : "no block read");

export function configurationEvidence(r: InspectionResult, source: EvidenceSource): ConfigurationEvidence {
  const i = r.inspected;
  // The chain is established only by the inspector's passed "source" check (chain ID equals the
  // literal); without it there is no context to compare execution evidence with.
  const chainChecked = r.checks.some((c) => c.id === "source" && c.status === "pass");
  const context =
    chainChecked && r.block && i.roles && i.roleKey && i.agent
      ? { source, chainId: L.chainId, safe: i.safe, roles: i.roles, roleKey: i.roleKey, agent: i.agent as Address, blockHash: r.block.hash }
      : null;
  return { context, result: r.result, checks: r.checks };
}

function sourceOf(r: InspectionResult, recorded: RecordedInspection | null): ScreenModel["source"] {
  if (recorded)
    return {
      kind: "recorded-local-fork",
      label: "Recorded local-fork evidence · not a live read",
      detail: `Recorded from an inspector run on a local fork of Base (forked at block ${Number(recorded.upstreamForkBlock).toLocaleString("en-US")}; read at ${blockText(r)}), commit ${recorded.commit.slice(0, 7)}. It is not evidence about any public deployment.`,
    };
  if (r.source === "local-fork") return { kind: "local-fork", label: `Local fork of Base · ${blockText(r)} (development)`, detail: "A live read of a local anvil fork. It is not evidence about any public deployment." };
  return { kind: "public-chain", label: `Live read of Base · ${blockText(r)}`, detail: "Read from public Base RPC endpoints at the block shown." };
}

function summary(r: InspectionResult): ScreenModel["summary"] {
  if (r.result !== "matches preset") {
    const lines = ["What this agent can do is not established: the configuration does not match the supported preset."];
    for (const x of r.reasons) lines.push(x.message);
    return { established: false, lines };
  }
  const o = r.operationalState;
  const lines = [
    `Agent ${short(r.inspected.agent ?? "")} may swap WETH for USDC through the Uniswap Universal Router (one pool, fee 0.05%), with the Safe as the only recipient. The role grants nothing else.`,
    `Authorized input budget: ${weth(L.preset.budgetWei)} in total (one-off, no refill).`,
  ];
  if (o.effectiveAllowanceWei !== null) lines.push(`Remaining allowance: ${weth(o.effectiveAllowanceWei)} at ${blockText(r)}.`);
  else lines.push("Remaining allowance: unknown.");
  lines.push("The allowance is one limit among several: the Safe's funds, its approvals, the Permit2 expiry and the swap's conditions also limit what the agent can execute.");
  return { established: true, lines };
}

function configurationCard(r: InspectionResult): Card {
  const where = r.block ? `Read at ${blockText(r)}, hash ${short(r.block.hash)}.` : "No block was read.";
  if (r.result === "matches preset") return { tone: "match", label: "Matches preset", lines: [where, `All ${r.checks.length} checks passed.`] };
  if (r.result === "permission mismatch") return { tone: "mismatch", label: "Permission mismatch", lines: [where, ...r.reasons.filter((x) => x.severity === "mismatch").map((x) => x.message)] };
  return { tone: "unknown", label: "Unknown", lines: [where, ...r.reasons.map((x) => x.message)] };
}

const LEVEL_C: Level = {
  id: "C",
  label: "Level C · Recorded local-fork evidence",
  detail: "Historical demonstration recorded on a local fork of Base. Not a live inspection of a public Safe.",
};

function controlViews(x: RecordedExecution): ControlView[] {
  const evidence = executionEvidence(x);
  return NAMED_CONTROLS.map((named) => {
    const records = x.records.filter((r) => r.controlId === named.id);
    const mapped = evidence?.controls.filter((c) => c.control === named.id) ?? [];
    const record = records.length === 1 ? records[0]! : null;
    const one = mapped.length === 1 ? mapped[0]! : null;
    const cause = records.length === 0 ? "This control was not run." : records.length > 1 ? "This control was reported more than once." : recordCause(record!, x);
    return {
      id: named.id,
      label: named.label,
      expected: named.expected,
      outcome: one ? one.outcome : "not run",
      asExpected: !!one && one.outcome === named.expected && one.reasonEstablished,
      cause,
      record,
    };
  });
}

function executionCard(x: RecordedExecution | null, controls: ControlView[] | null, recorded: boolean): Card {
  if (!x || !controls) {
    return recorded
      ? { tone: "neutral", label: "Not run", lines: ["No execution tests were recorded for this case."] }
      : { tone: "neutral", label: "Not run", lines: ["Execution tests are not run on live reads yet. They are shown for the recorded demonstration (level C); live tests on the demo Safe (level B) wait for its public deployment."] };
  }
  const passed = controls.filter((c) => c.asExpected).length;
  const first = x.records[0];
  const where = first ? `Simulated from the agent address at block ${first.simulationBlock.toLocaleString("en-US")}; read-only, not signed by the agent's key.` : "No control records.";
  const count = `${passed}/${controls.length} controls with the expected outcome and an established reason.`;
  if (passed === controls.length) return { tone: "match", label: "All required outcomes established", lines: [count, where] };
  const tone: Tone = controls.some((c) => c.outcome === "unexpected success") ? "mismatch" : "unknown";
  return { tone, label: "Required outcomes not established", lines: [count, where] };
}

export function buildModel(r: InspectionResult, recorded: RecordedInspection | null, execution: RecordedExecution | null = null): ScreenModel {
  const source = sourceOf(r, recorded);
  const configuration = configurationCard(r);
  // R3: the recorded designation is on the result itself, not only in the banner or the expand.
  if (recorded) configuration.lines.unshift("Recorded on a local fork: not the current permissions of any public Safe.");
  const verification = overallVerification(configurationEvidence(r, source.kind), execution ? executionEvidence(execution) : null);
  const controls = execution ? controlViews(execution) : null;
  const overall: ScreenModel["overall"] =
    verification.result !== "verified within scope"
      ? { tone: "neutral", label: "Not verified", lines: verification.missing, verification }
      : recorded
        ? {
            tone: "match",
            label: "Verified within scope",
            qualifier: "At the recorded local-fork block only",
            lines: [
              "Configuration and all required controls agree for the inspected role and state.",
              "This role only; not wallet-wide. Does not establish the current permissions of a public Safe, certify wallet security or protect against trading losses.",
            ],
            verification,
          }
        : { tone: "match", label: "Verified within scope", qualifier: `At ${blockText(r)} only`, lines: ["This role only; not wallet-wide."], verification };
  return {
    source,
    summary: summary(r),
    configuration,
    execution: executionCard(execution, controls, !!recorded),
    level: recorded ? LEVEL_C : null,
    controls,
    overall,
    result: r,
  };
}
