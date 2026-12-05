// Recorded local-fork inspections (decision 4, F1, F5): bundled JSON from actual inspector runs,
// shown with their provenance and never as a live read.
import type { Address, Hex } from "viem";
import type { InspectionResult } from "../../inspector/src/types.js";
import type { RecordedExecution } from "./execution.js";
import aboveBudget from "./recorded/above-budget.json";
import afterSwapExecution from "./recorded/after-swap.execution.json";
import afterSwap from "./recorded/after-swap.json";
import demoExecution from "./recorded/demo.execution.json";
import demo from "./recorded/demo.json";
import periodic from "./recorded/periodic.json";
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
}

export const RECORDED: readonly RecordedInspection[] = [demo, afterSwap, aboveBudget, periodic, unregistered] as unknown as RecordedInspection[];

export const EXAMPLE = RECORDED[0]!;

/** #12: execution evidence recorded in the same run, for the cases that have it. */
export const RECORDED_EXECUTION: Readonly<Record<string, RecordedExecution>> = {
  demo: demoExecution as unknown as RecordedExecution,
  "after-swap": afterSwapExecution as unknown as RecordedExecution,
};
