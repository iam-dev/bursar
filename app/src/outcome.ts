import type { InspectionResult } from "../../inspector/src/types.js";

/** What one live inspection request ended with. Only "result" carries an InspectionResult. */
export type RunOutcome =
  | { kind: "result"; result: InspectionResult }
  | { kind: "wrong-network"; chainId: string }
  | { kind: "timeout"; host: string }
  | { kind: "error"; code: string; message: string };

export type Runner = (safe: `0x${string}`, hooks: { onSlow: () => void }) => Promise<RunOutcome>;
