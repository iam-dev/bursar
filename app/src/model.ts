// InspectionResult -> what the screen shows (spec 11.2). Pure. Every state follows the inspector's
// `result`, check `status` and reason codes, never detail text. The summary describes the preset's
// permission only when the configuration matches it; otherwise it says it is not established.
import { type Address, formatEther } from "viem";
import { L } from "../../inspector/src/literals.js";
import type { InspectionResult } from "../../inspector/src/types.js";
import { type ControlRecord, type MappedRecord, type RecordedExecution, mapRecords } from "./execution.js";
import type { RecordedInspection } from "./recorded.js";
import type { DriftTransaction } from "./drift.js";
import type { RevocationTransaction } from "./revocation.js";
import { type ConfigurationEvidence, type EvidenceSource, type ExecutionEvidence, type ExecutionOutcome, NAMED_CONTROLS, type OverallVerification, controlStatus, overallVerification } from "./verification.js";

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
  tone: Tone;
  cause: string;
  record: ControlRecord | null;
}

/** Which simulation level the screen shows (issue #12): only C exists until #9. */
export interface Level {
  id: "C";
  label: string;
  detail: string;
}

/** #13: the recorded before-and-after transition; the screen's current verdict is the AFTER one. */
export interface RevocationView {
  statement: string;
  before: { block: string; hash: string; overall: Card; swap: ControlView | null };
  transaction: RevocationTransaction;
  after: { block: string; hash: string; overall: Card; swap: MappedRecord | null; asExpected: boolean };
  /** F5: why the BEFORE evidence does not count for the AFTER state, in the existing rule's own words. */
  invalidated: string[];
  unchanged: string[];
}

/** #15: the recorded permission-drift transition; the screen's current verdict is the AFTER one. */
export interface DriftView {
  statement: string;
  /** F3: the unchanged funding and approvals, in plain words. */
  constraint: string;
  before: { block: string; hash: string; overall: Card; allowance: string };
  transaction: DriftTransaction;
  after: { block: string; hash: string; overall: Card; allowance: string; reasons: string[] };
  /** A4: why the BEFORE evidence does not count for the AFTER state, in the existing rule's own words. */
  invalidated: string[];
  unchanged: string[];
}

export interface ScreenModel {
  source: { kind: EvidenceSource; label: string; detail: string };
  summary: { established: boolean; lines: string[] };
  configuration: Card;
  execution: Card;
  level: Level | null;
  controls: ControlView[] | null;
  overall: Card & { verification: OverallVerification };
  revocation: RevocationView | null;
  drift: DriftView | null;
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

function controlViews(evidence: ExecutionEvidence, mapped: MappedRecord[]): ControlView[] {
  return NAMED_CONTROLS.map((named) => {
    const { result, problem } = controlStatus(named, evidence.controls);
    const own = mapped.filter((m) => m.record.controlId === named.id);
    const one = own.length === 1 ? own[0]! : null;
    const outcome = result ? result.outcome : "not run";
    return {
      id: named.id,
      label: named.label,
      expected: named.expected,
      outcome,
      asExpected: problem === null,
      tone: problem === null ? "match" : outcome === "unexpected success" ? "mismatch" : "unknown",
      cause: one ? one.cause : `${problem}.`,
      record: one ? one.record : null,
    };
  });
}

function executionCard(controls: ControlView[] | null, block: number | null, recorded: boolean): Card {
  if (!controls) {
    return recorded
      ? { tone: "neutral", label: "Not run", lines: ["No execution tests were recorded for this case."] }
      : { tone: "neutral", label: "Not run", lines: ["Execution tests are not run on live reads. They are shown for the recorded demonstration on a local fork of Base (level C); live tests on the public demo Safe (level B) are not part of this build, so for it Bursar shows configuration evidence only."] };
  }
  const passed = controls.filter((c) => c.asExpected).length;
  const lines = [
    `${passed}/${controls.length} controls with the expected outcome and an established reason.`,
    block === null ? "No control records." : `Simulated from the agent address at block ${block.toLocaleString("en-US")}; read-only, not signed by the agent's key.`,
  ];
  if (passed === controls.length) return { tone: "match", label: "All required outcomes established", lines };
  return { tone: controls.some((c) => c.tone === "mismatch") ? "mismatch" : "unknown", label: "Required outcomes not established", lines };
}

function overallCard(verification: OverallVerification, recorded: boolean, r: InspectionResult): ScreenModel["overall"] {
  if (verification.result !== "verified within scope") return { tone: "neutral", label: "Not verified", lines: verification.missing, verification };
  return {
    tone: "match",
    label: "Verified within scope",
    verification,
    ...(recorded
      ? {
          qualifier: "At the recorded local-fork block only",
          lines: [
            "Configuration and all required controls agree for the inspected role and state.",
            "This role only; not wallet-wide. Does not establish the current permissions of a public Safe, certify wallet security or protect against trading losses.",
          ],
        }
      : { qualifier: `At ${blockText(r)} only`, lines: ["This role only; not wallet-wide."] }),
  };
}

export const REVOCATION_STATEMENT = "Agent membership revoked. The underlying permission configuration remains stored.";

/** The AFTER execution card: the one control after revocation, never the six named controls. */
function revokedSwapCard(m: MappedRecord | null): Card {
  const ok = m !== null && m.result.outcome === "expected rejection" && m.result.reasonEstablished;
  return {
    tone: ok ? "match" : m?.result.outcome === "unexpected success" ? "mismatch" : "unknown",
    label: ok ? "Previously authorized swap rejected" : "Revocation not established by test",
    lines: [
      m ? `The same swap as before the revocation, byte for byte: ${m.result.outcome} (${m.cause}).` : "The swap after revocation was not run.",
      m ? `Simulated from the agent address at block ${m.record.simulationBlock.toLocaleString("en-US")}; read-only, not signed by the agent's key.` : "",
      "This shows that the revocation took effect. It is not evidence for a verified role: the named controls were not run on the revoked role.",
    ].filter((l) => l !== ""),
  };
}

function revocationModel(rec: RecordedInspection, after: InspectionResult, afterEvidence: ExecutionEvidence | null, afterMapped: MappedRecord[], overall: Card): RevocationView {
  const rv = rec.revocation!;
  const before = buildModel(rv.before.result, { ...rec, revocation: undefined }, rv.before.execution);
  const beforeEvidence = mapRecords(rv.before.execution).evidence;
  // F5: the existing rule, applied to the AFTER configuration with the BEFORE controls.
  const carried = overallVerification(configurationEvidence(after, "recorded-local-fork"), beforeEvidence);
  const swap = afterMapped.find((m) => m.record.controlId === "revoked-swap") ?? null;
  const n = (x: string) => Number(x).toLocaleString("en-US");
  return {
    statement: REVOCATION_STATEMENT,
    before: { block: n(rv.before.result.block?.number ?? "0"), hash: rv.before.result.block?.hash ?? "", overall: before.overall, swap: before.controls?.find((c) => c.id === "authorized-swap") ?? null },
    transaction: rv.transaction,
    after: {
      block: n(after.block?.number ?? "0"),
      hash: after.block?.hash ?? "",
      overall,
      swap,
      asExpected: !!afterEvidence && swap !== null && swap.result.outcome === "expected rejection" && swap.result.reasonEstablished,
    },
    invalidated: carried.result === "verified within scope" ? [] : carried.missing,
    unchanged: [...rv.unchanged.reads.map(([label]) => label), ...rv.unchanged.checks.map((c) => `inspector check "${c}"`)],
  };
}

export const DRIFT_STATEMENT = "The owner raised the role's allowance from 0.05 WETH to 0.10 WETH. The configuration no longer matches the preset; the earlier verification is no longer current.";

/** The AFTER execution card for drift: no controls were run after the change (spec 15, D4). */
function driftExecutionCard(beforeBlock: string): Card {
  return {
    tone: "neutral",
    label: "Not run after the change",
    lines: [
      `The named controls were run at block ${beforeBlock}, before the change. They are not evidence for the changed configuration.`,
      "A configuration that does not match the preset is not verified, whatever the controls show; they were not re-run.",
    ],
  };
}

function driftModel(rec: RecordedInspection, after: InspectionResult, overall: Card): DriftView {
  const d = rec.drift!;
  const before = buildModel(d.before.result, { ...rec, drift: undefined }, d.before.execution);
  const beforeEvidence = mapRecords(d.before.execution).evidence;
  // A4: the existing rule, applied to the AFTER configuration with the BEFORE controls.
  const carried = overallVerification(configurationEvidence(after, "recorded-local-fork"), beforeEvidence);
  const n = (x: string) => Number(x).toLocaleString("en-US");
  const weth = (wei: string) => `${formatEther(BigInt(wei))} WETH`;
  const c = d.constraints;
  const limit = [c.safeWeth, c.erc20Approval, c.permit2Approval].map(BigInt).reduce((a, b) => (b < a ? b : a));
  return {
    statement: DRIFT_STATEMENT,
    constraint: `The Safe's funding (${weth(c.safeWeth)}), its ERC-20 approval (${weth(c.erc20Approval)}) and its Permit2 approval (${weth(c.permit2Approval)}) are unchanged and still constrain input to at most ${weth(String(limit))}. The raised allowance does not raise the input currently available; no swap of any amount is shown to execute.`,
    before: { block: n(d.before.result.block?.number ?? "0"), hash: d.before.result.block?.hash ?? "", overall: before.overall, allowance: weth(d.transaction.allowanceBalance.before) },
    transaction: d.transaction,
    after: { block: n(after.block?.number ?? "0"), hash: after.block?.hash ?? "", overall, allowance: weth(d.transaction.allowanceBalance.after), reasons: after.reasons.map((x) => x.code) },
    invalidated: carried.result === "verified within scope" ? [] : carried.missing,
    unchanged: [...d.unchanged.reads.map(([label]) => label), ...d.unchanged.checks.map((x) => `inspector check "${x}"`)],
  };
}

export function buildModel(r: InspectionResult, recorded: RecordedInspection | null, execution: RecordedExecution | null = null): ScreenModel {
  if (recorded?.revocation && execution === null) execution = recorded.revocation.after;
  const source = sourceOf(r, recorded);
  const configuration = configurationCard(r);
  // R3: the recorded designation is on the result itself, not only in the banner or the expand.
  if (recorded) configuration.lines.unshift("Recorded on a local fork: not the current permissions of any public Safe.");
  const { evidence, mapped } = execution ? mapRecords(execution) : { evidence: null, mapped: [] };
  const verification = overallVerification(configurationEvidence(r, source.kind), evidence);
  const revoked = !!recorded?.revocation;
  const drifted = !!recorded?.drift;
  const controls = evidence && !revoked ? controlViews(evidence, mapped) : null;
  const overall = overallCard(verification, !!recorded, r);
  return {
    source,
    summary: summary(r),
    configuration,
    execution: revoked
      ? revokedSwapCard(mapped.find((m) => m.record.controlId === "revoked-swap") ?? null)
      : drifted && execution === null
        ? driftExecutionCard(Number(recorded!.drift!.before.result.block?.number ?? "0").toLocaleString("en-US"))
        : executionCard(controls, mapped[0]?.record.simulationBlock ?? null, !!recorded),
    level: recorded ? LEVEL_C : null,
    controls,
    overall,
    revocation: revoked ? revocationModel(recorded!, r, evidence, mapped, overall) : null,
    drift: drifted ? driftModel(recorded!, r, overall) : null,
    result: r,
  };
}
