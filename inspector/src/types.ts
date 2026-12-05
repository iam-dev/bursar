// Output schema version 1 (spec "Output"). Integers are decimal strings.
import type { Address, Hex } from "viem";
import type { EvidenceSource } from "./registry.js";

export type ConfigurationResult = "matches preset" | "permission mismatch" | "unknown";
export type CheckStatus = "pass" | "fail" | "unknown";
export type Severity = "unknown" | "mismatch";

export interface Check {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface Reason {
  code: string;
  severity: Severity;
  check: string;
  message: string;
  evidence?: unknown;
}

export interface Warning {
  code: string;
  message: string;
}

export interface OperationalState {
  /** The allowance record as stored, read at the inspected block. */
  storedAllowance: { balanceWei: string; refillWei: string; maxRefillWei: string; period: string; timestamp: string } | null;
  /** Established only for the one-off form (refill 0, period 0); null (unknown) otherwise. */
  effectiveAllowanceWei: string | null;
  erc20ApprovalWei: string | null;
  permit2ApprovalWei: string | null;
  permit2Expiration: string | null;
  permit2Expired: boolean | null;
  safeWethWei: string | null;
  safeUsdcUnits: string | null;
}

export interface OtherRole {
  roleKey: Hex;
  members: Address[];
  targets: { address: Address; clearance: "target" | "function"; options: number }[];
  scopedFunctions: number;
}

export interface InspectionResult {
  schemaVersion: 1;
  evidenceType: "configuration";
  source: EvidenceSource | null;
  result: ConfigurationResult;
  block: { number: string; hash: Hex; timestamp: string } | null;
  inspected: { safe: Address; roles: Address | null; roleKey: Hex | null; agent: Address | null; owner: Address | null; registration: string | null };
  checks: Check[];
  reasons: Reason[];
  warnings: Warning[];
  operationalState: OperationalState;
  otherRoles: OtherRole[];
  scopeOfClaim: { included: string[]; excluded: string[]; assumptions: string[]; limitations: string[] };
  executionEvidence: "not evaluated";
  overallVerification: "not established";
}
