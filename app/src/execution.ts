// Recorded execution evidence (#12, spec 12 F5): the records the existing Solidity classifier wrote
// (script/SimRecords.s.sol classify()) for the six named controls, and their mapping to the typed
// verification rule. The screen renders these records; it never derives an outcome itself.
import type { Address, Hex } from "viem";
import type { ExecutionEvidence, ExecutionOutcome } from "./verification.js";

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
  value: string;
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

export interface RecordedExecution {
  kind: "recorded-local-fork";
  id: string;
  commit: string;
  sourceModified: boolean;
  upstreamForkBlock: string;
  recordedAt: string;
  method: string;
  /** What the recorder compared before and after the calls; all unchanged, or nothing was written. */
  stateChecked: string[];
  records: ControlRecord[];
}

const ESTABLISHED: readonly ExecutionOutcome[] = ["authorized action succeeded", "expected rejection"];

/** Why a record cannot count as evidence about the bundle's context, or null. */
function offContext(r: ControlRecord, first: ControlRecord): string | null {
  if (r.observedChainId !== r.chainId) return "the node did not report the stated chain";
  for (const k of ["chainId", "simulationBlock"] as const) if (r[k] !== first[k]) return `different ${k}`;
  for (const k of ["blockHash", "safe", "roles", "roleKey", "caller"] as const) if (r[k].toLowerCase() !== first[k].toLowerCase()) return `different ${k}`;
  return null;
}

/**
 * The typed rule's input. The context comes from the records themselves; a record that is not
 * about that same context, chain, block and agent counts as inconclusive. `reasonEstablished` is
 * true only for the two outcomes the classifier gives with an established cause.
 */
export function executionEvidence(x: RecordedExecution): ExecutionEvidence | null {
  const first = x.records[0];
  if (!first) return null;
  return {
    context: { source: x.kind, chainId: first.chainId, safe: first.safe, roles: first.roles, roleKey: first.roleKey, agent: first.caller, blockHash: first.blockHash },
    controls: x.records.map((r) => {
      const off = offContext(r, first) !== null;
      const outcome: ExecutionOutcome = off ? "inconclusive" : r.outcome;
      return { control: r.controlId, outcome, reasonEstablished: !off && ESTABLISHED.includes(outcome) };
    }),
  };
}

/** The reason shown next to a record's outcome, including a context problem the mapping found. */
export function recordCause(r: ControlRecord, x: RecordedExecution): string {
  const off = x.records[0] ? offContext(r, x.records[0]) : null;
  return off ? `not about the same evidence context (${off}); ${r.cause}` : r.cause;
}
