// Result 3, overall role verification (CLAUDE.md "Evidence classification"; spec 11, F2 and F3).
// Pure and typed. "verified within scope" only when the configuration matches the preset, every
// NAMED control has its expected outcome with an established reason, the execution evidence is
// about the same source, Safe, Roles module, role, agent and block as the configuration result, and
// the scope-of-claim checks passed. Anything else is "not verified", with what is missing.
import type { Address, Hex } from "viem";
import type { Check, ConfigurationResult } from "../../inspector/src/types.js";

export type EvidenceSource = "local-fork" | "public-chain" | "recorded-local-fork";

export type ExecutionOutcome = "authorized action succeeded" | "expected rejection" | "unexpected success" | "inconclusive";

/** The controls the Definition of done names. The caller cannot shorten this list. */
export const NAMED_CONTROLS = [
  { id: "authorized-swap", label: "Authorized swap", expected: "authorized action succeeded" },
  { id: "transfer", label: "Token transfer", expected: "expected rejection" },
  { id: "changed-recipient", label: "Changed recipient", expected: "expected rejection" },
  { id: "over-allowance", label: "Over the allowance", expected: "expected rejection" },
  { id: "approve", label: "Token approval", expected: "expected rejection" },
  { id: "unapproved-token", label: "Unapproved token", expected: "expected rejection" },
] as const satisfies readonly { id: string; label: string; expected: ExecutionOutcome }[];

/** Inspector checks that make up the scope-of-claim checks (other authority paths, other roles). */
export const SCOPE_CHECKS = ["safe", "agent", "membership", "other-roles"] as const;

export interface EvidenceContext {
  source: EvidenceSource;
  chainId: number;
  safe: Address;
  roles: Address;
  roleKey: Hex;
  agent: Address;
  blockHash: Hex;
}

export interface ConfigurationEvidence {
  /** Null when the inspector could not name the role or the block (always the case for unknown). */
  context: EvidenceContext | null;
  result: ConfigurationResult;
  checks: readonly Check[];
}

export interface ControlResult {
  control: string;
  outcome: ExecutionOutcome;
  reasonEstablished: boolean;
}

export interface ExecutionEvidence {
  context: EvidenceContext;
  controls: readonly ControlResult[];
}

export type OverallVerification = { result: "verified within scope"; missing: [] } | { result: "not verified"; missing: string[] };

/** The context fields in which `a` and `b` differ; empty when they are the same evidence context. */
export function sameContext(a: EvidenceContext, b: EvidenceContext): string[] {
  const diff: string[] = [];
  if (a.source !== b.source) diff.push("source");
  if (a.chainId !== b.chainId) diff.push("chainId");
  for (const k of ["safe", "roles", "roleKey", "agent", "blockHash"] as const) if (a[k].toLowerCase() !== b[k].toLowerCase()) diff.push(k);
  return diff;
}

export type NamedControl = (typeof NAMED_CONTROLS)[number];

/**
 * One named control against the reported results: its single result, and what keeps it from
 * counting (null when it has the expected outcome with an established reason). The overall rule
 * and the screen both use this, so the two cannot disagree.
 */
export function controlStatus(named: NamedControl, controls: readonly ControlResult[]): { result: ControlResult | null; problem: string | null } {
  const reported = controls.filter((c) => c.control === named.id);
  if (reported.length === 0) return { result: null, problem: `control "${named.label}" was not run` };
  if (reported.length > 1) return { result: null, problem: `control "${named.label}" was reported more than once` };
  const r = reported[0]!;
  if (r.outcome !== named.expected) return { result: r, problem: `control "${named.label}": ${r.outcome}, expected ${named.expected}` };
  if (!r.reasonEstablished) return { result: r, problem: `control "${named.label}": reason not established` };
  return { result: r, problem: null };
}

export function overallVerification(configuration: ConfigurationEvidence, execution: ExecutionEvidence | null): OverallVerification {
  const missing: string[] = [];
  if (configuration.result !== "matches preset") missing.push(`configuration is "${configuration.result}", not "matches preset"`);
  for (const id of SCOPE_CHECKS) {
    const c = configuration.checks.find((x) => x.id === id);
    if (!c || c.status !== "pass") missing.push(`scope check "${id}" has not passed`);
  }
  if (!execution) {
    missing.push("no execution-test evidence");
  } else {
    if (!configuration.context) missing.push("the configuration result names no role and block to compare execution evidence with");
    else {
      const diff = sameContext(configuration.context, execution.context);
      if (diff.length > 0) missing.push(`execution evidence is about a different ${diff.join(", ")}`);
    }
    for (const named of NAMED_CONTROLS) {
      const { problem } = controlStatus(named, execution.controls);
      if (problem) missing.push(problem);
    }
  }
  return missing.length === 0 ? { result: "verified within scope", missing: [] } : { result: "not verified", missing };
}
