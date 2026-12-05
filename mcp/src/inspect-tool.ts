// bursar_inspect (spec 33, M2, M7/F3). Three separate results, from the existing inspector, the
// existing six-control simulation and classifier, and the existing overall verification rule.
// Live and recorded evidence are never combined; a live read without compatible six-control
// evidence is "not verified".
import { type Address, formatEther, getAddress } from "viem";
import { inspect } from "../../inspector/src/inspect.js";
import { L } from "../../inspector/src/literals.js";
import { findRegistration } from "../../inspector/src/registry.js";
import type { InspectionResult } from "../../inspector/src/types.js";
import { simulateControls } from "../../app/record/execution.js";
import { type RecordedExecution, mapRecords } from "../../app/src/execution.js";
import { configurationEvidence } from "../../app/src/model.js";
import { RECORDED, type RecordedInspection } from "../../app/src/recorded.js";
import { type EvidenceSource, type ExecutionEvidence, overallVerification } from "../../app/src/verification.js";
import { ENFORCEMENT, HISTORICAL, SCOPE, unsupported } from "./common.js";
import type { Fork } from "./fork.js";

function authorizedInput(r: InspectionResult): string {
  if (r.result !== "matches preset") return "not established: the configuration does not match the supported preset";
  const rem = r.operationalState.effectiveAllowanceWei;
  return `WETH to USDC through the Uniswap Universal Router (one pool, fee 0.05%), output to the Safe only; authorized input ${formatEther(BigInt(L.preset.budgetWei))} WETH in total (one-off), remaining ${rem === null ? "unknown" : `${formatEther(BigInt(rem))} WETH`} at this block. Funding, approvals and swap conditions also limit what can execute.`;
}

/** Execution records with the source they actually came from: a live simulation made now, or a recording. */
export interface SourcedExecution {
  source: EvidenceSource;
  execution: RecordedExecution;
}

/**
 * The three results, from one configuration read and the execution records about it (or none).
 * Each side keeps its own source, so recorded controls never count for a live read (F3).
 */
export function threeResults(r: InspectionResult, source: EvidenceSource, x: SourcedExecution | null, executionNote: string | null) {
  const mapped = x ? mapRecords(x.execution) : { evidence: null, mapped: [] };
  // mapRecords labels the context "recorded-local-fork"; it is replaced by where the records came from.
  const evidence: ExecutionEvidence | null = mapped.evidence && x ? { ...mapped.evidence, context: { ...mapped.evidence.context, source: x.source } } : null;
  const overall = overallVerification(configurationEvidence(r, source), evidence);
  return {
    block: r.block ? { number: r.block.number, hash: r.block.hash } : null,
    inspectedRole: { safe: r.inspected.safe, roles: r.inspected.roles, roleKey: r.inspected.roleKey, agent: r.inspected.agent },
    configuration: { result: r.result, reasons: r.reasons, warnings: r.warnings },
    executionEvidence: {
      note: executionNote,
      controls: mapped.mapped.map((m) => ({
        control: m.record.controlId,
        outcome: m.result.outcome,
        reasonEstablished: m.result.reasonEstablished,
        cause: m.cause,
        decodedError: m.record.decoded.present ? m.record.decoded.error : null,
        simulationBlock: m.record.simulationBlock,
      })),
    },
    overall,
    authorizedInput: authorizedInput(r),
    scope: SCOPE,
    note: ENFORCEMENT,
  };
}

export async function inspectLive(fork: Fork, safeArg: string) {
  const safe = getAddress(safeArg);
  const reg = findRegistration(fork.registry, safe);
  if (!reg) return unsupported("this Safe is not a registered demonstration on the local fork");
  const r = await inspect({ rpc: fork.rpc, safe, registry: fork.registry });
  let execution: SourcedExecution | null = null;
  let note: string | null = "Simulated now from the agent address through the Roles module (read-only eth_call at the block read); not signed by the agent's key.";
  const i = r.inspected;
  if (r.block && i.roles && i.roleKey && i.agent) {
    try {
      const f = { safe: i.safe, roles: i.roles, roleKey: i.roleKey, agent: i.agent as Address, owner: reg.owner };
      const sim = await simulateControls(fork.url, fork.rpc, `mcp-inspect-${process.pid}`, f, r.block);
      execution = { source: "local-fork", execution: { method: note, stateChecked: sim.stateChecked, records: sim.records } };
    } catch (e) {
      note = `the six controls could not be simulated at this block: ${(e as Error).message.slice(0, 200)}`;
    }
  } else note = "no role or block to simulate at";
  return { mode: "live-fork" as const, network: "local-fork", ...threeResults(r, "local-fork", execution, note) };
}

/** Registered recordings of this Safe; exactly one, or the answer is unsupported. */
export function recordingFor(safeArg: string): RecordedInspection | string {
  const safe = safeArg.toLowerCase();
  const found = RECORDED.filter((x) => x.registered && x.kind === "recorded-local-fork" && x.identities.safe.toLowerCase() === safe);
  if (found.length === 0) return "no live fork is configured and no recording of this Safe exists";
  if (found.length > 1) return "more than one recording of this Safe exists; no single recorded answer";
  return found[0]!;
}

export function inspectRecorded(safeArg: string) {
  const rec = recordingFor(safeArg);
  if (typeof rec === "string") return unsupported(rec);
  return {
    mode: "recorded" as const,
    network: "local-fork",
    historical: HISTORICAL,
    provenance: { recording: rec.id, title: rec.title, commit: rec.commit, recordedAt: rec.recordedAt, upstreamForkBlock: rec.upstreamForkBlock },
    ...threeResults(rec.result, "recorded-local-fork", rec.execution ? { source: "recorded-local-fork", execution: rec.execution } : null, rec.execution ? rec.execution.method : null),
  };
}
