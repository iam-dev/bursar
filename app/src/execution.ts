// Recorded execution evidence (#12, spec 12 F5): the records the existing Solidity classifier wrote
// (script/SimRecords.s.sol classify()) for the six named controls, and their mapping to the typed
// verification rule. The screen renders these records; it never derives an outcome itself.
import type { Address, Hex } from "viem";
import { type ControlResult, type EvidenceContext, type ExecutionEvidence, type ExecutionOutcome, sameContext } from "./verification.js";

export interface DecodedResult {
  present: boolean;
  where?: string;
  error?: string;
  selector?: Hex;
  status?: string;
  args?: string[];
  message?: string;
  wrappedInExecutionFailed?: boolean;
}

/** One classifier record (SimRecords._record), plus the call's value and operation. */
export interface ControlRecord {
  controlId: string;
  baselineId: string;
  scenario: string;
  source: string;
  chainId: number;
  observedChainId: number;
  forkBlock: number;
  simulationBlock: number;
  blockHash: Hex;
  safe: Address;
  roles: Address;
  roleKey: Hex;
  caller: Address;
  target: Address;
  value: number;
  operation: "call" | "delegatecall";
  calldata: Hex;
  expected: string;
  expectedInfo?: Hex;
  changedField: string;
  rawResult: Hex;
  decoded: DecodedResult;
  enforcementLayer: string;
  outcome: ExecutionOutcome;
  cause: string;
}

/** Execution evidence recorded in the same run as a configuration result (RecordedInspection.execution). */
export interface RecordedExecution {
  method: string;
  /** What the recorder compared before and after the calls; all unchanged, or nothing was written. */
  stateChecked: string[];
  records: ControlRecord[];
}

/** A record as the typed rule sees it, with the reason shown next to its outcome. */
export interface MappedRecord {
  record: ControlRecord;
  result: ControlResult;
  cause: string;
}

const ESTABLISHED: readonly ExecutionOutcome[] = ["authorized action succeeded", "expected rejection"];

/** Level C: a record simulated on a local fork, shown as recorded. Only that source maps to "recorded-local-fork". */
const LEVEL_C_RECORD_SOURCE = "local-fork";

const contextOf = (r: ControlRecord): EvidenceContext => ({
  source: "recorded-local-fork",
  chainId: r.chainId,
  safe: r.safe,
  roles: r.roles,
  roleKey: r.roleKey,
  agent: r.caller,
  blockHash: r.blockHash,
});

/**
 * The typed rule's input, in one pass. The context comes from the records themselves; a record
 * about another context, or from a node that reported another chain, counts as inconclusive.
 * `reasonEstablished` is true only for the two outcomes the classifier gives with an established cause.
 */
export function mapRecords(x: RecordedExecution): { evidence: ExecutionEvidence | null; mapped: MappedRecord[] } {
  const first = x.records[0];
  if (!first) return { evidence: null, mapped: [] };
  const context = contextOf(first);
  const mapped = x.records.map((record) => {
    const diff = sameContext(context, contextOf(record));
    if (record.simulationBlock !== first.simulationBlock) diff.push("simulationBlock");
    const off =
      record.source !== LEVEL_C_RECORD_SOURCE
        ? `record source is "${record.source}", not "${LEVEL_C_RECORD_SOURCE}"`
        : record.observedChainId !== record.chainId
          ? "the node did not report the stated chain"
          : diff.length > 0
            ? `different ${diff.join(", ")}`
            : null;
    const outcome: ExecutionOutcome = off ? "inconclusive" : record.outcome;
    return {
      record,
      result: { control: record.controlId, outcome, reasonEstablished: !off && ESTABLISHED.includes(outcome) },
      cause: off ? `not about the same evidence context (${off}); ${record.cause}` : record.cause,
    };
  });
  return { evidence: { context, controls: mapped.map((m) => m.result) }, mapped };
}
