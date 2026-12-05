// Shared wording and shapes of every tool response (spec 33: evidence modes, D4).
export type Mode = "live-fork" | "recorded" | "unsupported";

/** Said in every response: Bursar is an opt-in pre-flight check; Zodiac Roles enforces. */
export const ENFORCEMENT =
  "Opt-in pre-flight evidence about one role at one block. Zodiac Roles enforces when a transaction is executed; this answer is not an authorization of any transaction.";

export const SCOPE = "This role only, at the stated block; not wallet-wide. Enforcement is Zodiac Roles.";

export const HISTORICAL = "Historical recorded evidence from a local fork of Base; not a live read and not an authorization of this transaction.";

export const TOOL_DESCRIPTION_PREFIX = "Call before the agent signs any transaction from the Safe. Opt-in pre-flight evidence; Zodiac Roles enforces.";

export interface Unsupported {
  mode: "unsupported";
  reason: string;
  note: string;
}

export const unsupported = (reason: string): Unsupported => ({ mode: "unsupported", reason, note: ENFORCEMENT });
