// #13 (approach A): a recorded before-and-after transition of one fixture. The owner removed the
// agent's membership of the role in one mined local-fork transaction. The recorded case's own
// `result` is the AFTER inspection; this section keeps BEFORE, the transaction and what stayed.
import type { Address, Hex } from "viem";
import type { InspectionResult } from "../../inspector/src/types.js";
import type { RecordedExecution } from "./execution.js";

export interface RevocationTransaction {
  /** Always "local-fork": mined on the loopback anvil fork, never on public Base. */
  network: "local-fork";
  hash: Hex;
  blockNumber: string;
  blockHash: Hex;
  from: Address;
  to: Address;
  /** The Safe's own event for the execution (ExecutionSuccess), checked; ExecutionFailure was absent. */
  safeExecution: "ExecutionSuccess";
  /** The decoded Roles AssignRoles event. */
  assignRoles: { module: Address; roleKeys: Hex[]; memberOf: boolean[] };
  /** The agent's membership word in Roles storage, read at the blocks before and after. */
  membershipWord: { before: Hex; after: Hex };
  /** Whether the agent is still an enabled module of Roles afterwards (F2: membership, not module access, was removed). */
  agentModuleEnabledAfter: boolean;
}

export interface RecordedRevocation {
  before: { result: InspectionResult; execution: RecordedExecution };
  transaction: RevocationTransaction;
  /** F4: what was compared between BEFORE and AFTER and found equal. */
  unchanged: { reads: [string, string][]; checks: string[] };
  /** The one control after revocation (revoked-swap), at the AFTER block. */
  after: RecordedExecution;
}
