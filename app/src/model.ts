// InspectionResult -> what the screen shows (spec 11.2). Pure. Every state follows the inspector's
// `result`, check `status` and reason codes, never detail text. The summary describes the preset's
// permission only when the configuration matches it; otherwise it says it is not established.
import { type Address, formatEther } from "viem";
import { L } from "../../inspector/src/literals.js";
import type { InspectionResult } from "../../inspector/src/types.js";
import type { RecordedInspection } from "./recorded.js";
import { type ConfigurationEvidence, type EvidenceSource, type ExecutionEvidence, type OverallVerification, overallVerification } from "./verification.js";

export type Tone = "match" | "mismatch" | "unknown" | "neutral";

export interface Card {
  tone: Tone;
  label: string;
  lines: string[];
}

export interface ScreenModel {
  source: { kind: EvidenceSource; label: string; detail: string };
  summary: { established: boolean; lines: string[] };
  configuration: Card;
  execution: Card;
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

export function buildModel(r: InspectionResult, recorded: RecordedInspection | null, execution: ExecutionEvidence | null = null): ScreenModel {
  const source = sourceOf(r, recorded);
  const configuration = configurationCard(r);
  // R3: the recorded designation is on the result itself, not only in the banner or the expand.
  if (recorded) configuration.lines.unshift("Recorded on a local fork: not the current permissions of any public Safe.");
  const verification = overallVerification(configurationEvidence(r, source.kind), execution);
  return {
    source,
    summary: summary(r),
    configuration,
    execution: execution
      ? { tone: "neutral", label: "Supplied", lines: [] }
      : { tone: "neutral", label: "Not evaluated", lines: ["Execution tests from the agent address are not part of this view yet (#12)."] },
    overall:
      verification.result === "verified within scope"
        ? { tone: "match", label: "Verified within scope", lines: ["This role only; not wallet-wide."], verification }
        : { tone: "neutral", label: "Not verified", lines: verification.missing, verification },
    result: r,
  };
}
