// bursar_test_action (spec 33, M3 to M5, F1, F2). Live-fork: one read-only eth_call of the exact
// action from the agent through Roles, at the fork's current block, judged by the unchanged
// Solidity classifier with the expectation that the action executes. Recorded: an exact match on
// the action and the whole evidence context, block included. Everything else: unsupported.
import { type Address, type Hex, encodeAbiParameters, getAddress, keccak256, toFunctionSelector } from "viem";
import { L } from "../../inspector/src/literals.js";
import { findRegistration } from "../../inspector/src/registry.js";
import { getBlock } from "../../inspector/src/rpc.js";
import { simulateControls } from "../../app/record/execution.js";
import type { ControlRecord } from "../../app/src/execution.js";
import { RECORDED } from "../../app/src/recorded.js";
import { ENFORCEMENT, HISTORICAL, unsupported } from "./common.js";
import type { Fork } from "./fork.js";
import type { TestActionArgs } from "./server.js";

export type ActionResult = "authorized-in-simulation" | "rejected" | "inconclusive";

export interface Action {
  to: Address;
  value: bigint;
  operation: number;
  data: Hex;
}

/** keccak256(abi.encode(address to, uint256 value, uint8 operation, bytes data)): canonical ABI encoding (F1). */
export function actionHash(a: Action): Hex {
  return keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "uint8" }, { type: "bytes" }], [a.to, a.value, a.operation, a.data]));
}

/** Parses the tool input; a string is the reason it is unsupported. */
export function parseAction(a: TestActionArgs["action"]): Action | string {
  if (a.operation !== 0) return a.operation === 1 ? "delegatecall is not supported" : "unknown operation";
  const value = BigInt(a.value);
  if (value !== 0n) return "only value 0 is supported (the preset grants no value transfer)";
  return { to: getAddress(a.to), value, operation: 0, data: a.data.toLowerCase() as Hex };
}

const SEL = {
  ConditionViolation: toFunctionSelector("ConditionViolation(uint8,bytes32)"),
  NoMembership: toFunctionSelector("NoMembership()"),
  NotAuthorized: toFunctionSelector("NotAuthorized(address)"),
} as const;

/**
 * PR #49 review F1: only Roles' authorization errors, with valid decoded arguments, establish a
 * permission rejection: ConditionViolation with a known status other than Ok, NoMembership, and
 * NotAuthorized naming an address. Roles' other errors (ModuleTransactionFailed,
 * CalldataOutOfBounds, FunctionSignatureTooShort, MalformedMultiEntrypoint) do not.
 */
export function isAuthorizationRejection(d: ControlRecord["decoded"]): boolean {
  if (!d.present || d.where !== "outer revert of the Roles call" || d.wrappedInExecutionFailed) return false;
  const sel = d.selector?.toLowerCase();
  const args = d.args ?? [];
  if (d.error === "ConditionViolation" && sel === SEL.ConditionViolation) return args.length === 2 && typeof d.status === "string" && d.status !== "Ok";
  if (d.error === "NoMembership" && sel === SEL.NoMembership) return args.length === 0;
  if (d.error === "NotAuthorized" && sel === SEL.NotAuthorized) return args.length === 1 && /^[0-9]+$/.test(args[0]!) && BigInt(args[0]!) < 1n << 160n;
  return false;
}

/**
 * The classifier's verdict for an action the agent intends to execute, mapped by its own fields
 * only (spec F2). `rejected` needs layer roles (set by the classifier only for an outer revert with
 * one of Roles' own errors, exact argument length and a known status) and an authorization error
 * (review F1); everything else is inconclusive. No field is attributed.
 */
export function mapVerdict(r: Pick<ControlRecord, "outcome" | "enforcementLayer" | "decoded">): ActionResult {
  if (r.outcome === "authorized action succeeded" && r.enforcementLayer === "none") return "authorized-in-simulation";
  if (r.outcome === "inconclusive" && r.enforcementLayer === "roles" && isAuthorizationRejection(r.decoded)) return "rejected";
  return "inconclusive";
}

const EXPLAIN: Record<ActionResult, string> = {
  "authorized-in-simulation": "Roles allowed this exact action and it executed in a read-only simulation at the stated block. It may still fail or be rejected when executed later or in another state.",
  rejected: "Roles rejected this exact action at the stated block with the decoded error. Which field of the action caused it is not attributed.",
  inconclusive: "The cause of the result was not established; this is neither an authorization nor a rejection.",
};

function answer(result: ActionResult, hash: Hex, r: ControlRecord) {
  return {
    result,
    explanation: EXPLAIN[result],
    actionHash: hash,
    context: { chainId: r.chainId, safe: r.safe, roles: r.roles, roleKey: r.roleKey, agent: r.caller, blockNumber: String(r.simulationBlock), blockHash: r.blockHash, source: r.source },
    classifier: { outcome: r.outcome, enforcementLayer: r.enforcementLayer, cause: r.cause, decoded: r.decoded },
    note: ENFORCEMENT,
  };
}

let runs = 0;

export async function testActionLive(fork: Fork, a: TestActionArgs) {
  const action = parseAction(a.action);
  if (typeof action === "string") return unsupported(action);
  const reg = findRegistration(fork.registry, getAddress(a.safe));
  if (!reg) return unsupported("this Safe is not a registered demonstration on the local fork");
  if (a.agent && getAddress(a.agent) !== reg.agent) return unsupported("the agent is not the registered member of the inspected role");
  const block = await getBlock(fork.rpc, "latest");
  if (a.at && (BigInt(a.at.blockNumber) !== block.number || a.at.blockHash.toLowerCase() !== block.hash.toLowerCase()))
    return unsupported(`the requested block is not the local fork's current block ${block.number}`);
  const hash = actionHash(action);
  const f = { safe: reg.safe, roles: reg.roles, roleKey: reg.roleKey, agent: reg.agent, owner: reg.owner };
  try {
    const sim = await simulateControls(fork.url, fork.rpc, `mcp-action-${process.pid}-${++runs}`, f, block, {
      sig: "buildAction()",
      env: { BURSAR_ACTION_TO: action.to, BURSAR_ACTION_DATA: action.data },
    });
    const r = sim.records[0];
    if (sim.records.length !== 1 || !r || r.calldata.toLowerCase() !== action.data || getAddress(r.target) !== action.to)
      throw new Error("the classified call is not the proposed action");
    const result = r.observedChainId === L.chainId && r.blockHash.toLowerCase() === block.hash.toLowerCase() ? mapVerdict(r) : "inconclusive";
    return { mode: "live-fork" as const, network: "local-fork", ...answer(result, hash, r), stateChecked: sim.stateChecked };
  } catch (e) {
    return {
      mode: "live-fork" as const,
      network: "local-fork",
      result: "inconclusive" as const,
      explanation: EXPLAIN.inconclusive,
      actionHash: hash,
      cause: `the simulation did not complete as stated: ${(e as Error).message.slice(0, 200)}`,
      note: ENFORCEMENT,
    };
  }
}

/** Every recorded control record, with the recording it belongs to. */
function recordedControls() {
  return RECORDED.filter((x) => x.registered && x.kind === "recorded-local-fork").flatMap((rec) => {
    const records = [...(rec.execution?.records ?? []), ...(rec.revocation?.before.execution.records ?? []), ...(rec.revocation?.after.records ?? [])];
    return records.map((r) => ({ rec, r }));
  });
}

export function testActionRecorded(a: TestActionArgs) {
  const action = parseAction(a.action);
  if (typeof action === "string") return unsupported(action);
  if (!a.at) return unsupported("no live fork is configured; recorded evidence needs the exact block (at: blockNumber and blockHash)");
  const hash = actionHash(action);
  const safe = getAddress(a.safe);
  const hit = recordedControls().find(({ rec, r }) => {
    const sameAction = actionHash({ to: getAddress(r.target), value: BigInt(r.value), operation: r.operation === "call" ? 0 : 1, data: r.calldata.toLowerCase() as Hex }) === hash;
    return (
      sameAction &&
      r.source === "local-fork" &&
      r.chainId === L.chainId &&
      r.observedChainId === L.chainId &&
      getAddress(r.safe) === safe &&
      getAddress(rec.identities.safe) === safe &&
      getAddress(r.roles) === getAddress(rec.identities.roles) &&
      r.roleKey.toLowerCase() === rec.identities.roleKey.toLowerCase() &&
      getAddress(r.caller) === getAddress(rec.identities.agent) &&
      (!a.agent || getAddress(a.agent) === getAddress(r.caller)) &&
      String(r.simulationBlock) === a.at!.blockNumber &&
      r.blockHash.toLowerCase() === a.at!.blockHash.toLowerCase()
    );
  });
  if (!hit) return unsupported("no recorded control matches this exact action and evidence context (Safe, Roles, role, agent, block and hash)");
  const { rec, r } = hit;
  // A recorded named control was classified against its own expectation; it is reported by the
  // same mapping, as what happened then, never as a decision about this transaction now.
  const result: ActionResult =
    r.outcome === "authorized action succeeded" ? "authorized-in-simulation" : r.outcome === "expected rejection" && r.enforcementLayer === "roles" && isAuthorizationRejection(r.decoded) ? "rejected" : "inconclusive";
  return {
    mode: "recorded" as const,
    network: "local-fork",
    historical: HISTORICAL,
    provenance: { recording: rec.id, control: r.controlId, commit: rec.commit, recordedAt: rec.recordedAt },
    ...answer(result, hash, r),
  };
}
