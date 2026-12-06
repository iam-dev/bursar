// #15 (permission drift): a recorded before-and-after transition of one fixture. The owner raised
// the role's allowance from 0.05 WETH to 0.10 WETH in one mined local-fork transaction. The
// recorded case's own `result` is the AFTER inspection; this section keeps BEFORE, the transaction
// and what stayed. No controls are run after the change (spec 15, D4).
import type { Address, Hex } from "viem";
import type { InspectionResult } from "../../inspector/src/types.js";
import type { RecordedExecution } from "./execution.js";

export interface DriftTransaction {
  /** Always "local-fork": mined on the loopback anvil fork, never on public Base. */
  network: "local-fork";
  hash: Hex;
  blockNumber: string;
  blockHash: Hex;
  from: Address;
  to: Address;
  /** The Safe's own event for the execution (ExecutionSuccess), checked; ExecutionFailure was absent. */
  safeExecution: "ExecutionSuccess";
  /** The decoded Roles SetAllowance event (amounts in wei, as decimal strings). */
  setAllowance: { allowanceKey: Hex; balance: string; maxRefill: string; refill: string; period: string };
  /** The allowance record read back from storage before and after (balance in wei). */
  allowanceBalance: { before: string; after: string };
}

export interface RecordedDrift {
  before: { result: InspectionResult; execution: RecordedExecution };
  transaction: DriftTransaction;
  /** F1: what was compared between BEFORE and AFTER and found equal (the permission policy other than the allowance). */
  unchanged: { reads: [string, string][]; checks: string[] };
  /** F3: the owner-held constraints on input, unchanged, in wei. */
  constraints: { safeWeth: string; erc20Approval: string; permit2Approval: string };
}
