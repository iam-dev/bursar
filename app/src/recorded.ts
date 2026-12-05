// Recorded local-fork inspections (decision 4, F1, F5): bundled JSON from actual inspector runs,
// shown with their provenance and never as a live read.
import type { Address, Hex } from "viem";
import type { InspectionResult } from "../../inspector/src/types.js";
import type { RecordedExecution } from "./execution.js";
import type { RecordedDrift } from "./drift.js";
import type { RecordedRevocation } from "./revocation.js";
import aboveBudget from "./recorded/above-budget.json";
import afterSwap from "./recorded/after-swap.json";
import demo from "./recorded/demo.json";
import drift from "./recorded/drift.json";
import periodic from "./recorded/periodic.json";
import revocation from "./recorded/revocation.json";
import unregistered from "./recorded/unregistered.json";

export interface RecordedInspection {
  kind: "recorded-local-fork";
  id: string;
  title: string;
  fixture: string;
  registered: boolean;
  commit: string;
  inspectorSourceModified: boolean;
  /** The upstream Base block the fork started from; the fixtures were deployed after it. */
  upstreamForkBlock: string;
  recordedAt: string;
  identities: { safe: Address; roles: Address; roleKey: Hex; agent: Address; owner: Address };
  result: InspectionResult;
  /** #12: the named controls, simulated in the same recording run at the same block; absent for cases without them. */
  execution?: RecordedExecution;
  /** #13: the BEFORE state, the owner's revocation and what stayed; `result` is the AFTER inspection. */
  revocation?: RecordedRevocation;
  /** #15: the BEFORE state, the owner's allowance raise and what stayed; `result` is the AFTER inspection. */
  drift?: RecordedDrift;
}

export const RECORDED: readonly RecordedInspection[] = [demo, afterSwap, revocation, drift, aboveBudget, periodic, unregistered] as unknown as RecordedInspection[];

export const EXAMPLE = RECORDED[0]!;

