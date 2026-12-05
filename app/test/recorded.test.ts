// #12.3 The recorded bundle (spec 12, F2, F3, F5): configuration and execution evidence from one
// recording run, about the same context, with the outcomes the named controls require.
import { describe, expect, it } from "vitest";
import { L } from "../../inspector/src/literals.js";
import afterSwapExecution from "../src/recorded/after-swap.execution.json";
import demoExecution from "../src/recorded/demo.execution.json";
import { type RecordedExecution, executionEvidence } from "../src/execution.js";
import { configurationEvidence } from "../src/model.js";
import { RECORDED } from "../src/recorded.js";
import { NAMED_CONTROLS, overallVerification } from "../src/verification.js";

const BUNDLES: [string, RecordedExecution][] = [
  ["demo", demoExecution as unknown as RecordedExecution],
  ["after-swap", afterSwapExecution as unknown as RecordedExecution],
];

describe.each(BUNDLES)("recorded execution evidence: %s", (id, x) => {
  const config = RECORDED.find((r) => r.id === id)!;

  it("comes from the same recording run as the configuration result", () => {
    expect(x.commit).toBe(config.commit);
    expect(x.recordedAt).toBe(config.recordedAt);
    expect(x.upstreamForkBlock).toBe(config.upstreamForkBlock);
    expect(x.sourceModified).toBe(false);
    expect(config.inspectorSourceModified).toBe(false);
  });

  it("has one record per named control, all at the configuration block, from the agent", () => {
    expect(x.records.map((r) => r.controlId)).toEqual(NAMED_CONTROLS.map((c) => c.id));
    for (const r of x.records) {
      expect(r.blockHash).toBe(config.result.block!.hash);
      expect(String(r.simulationBlock)).toBe(config.result.block!.number);
      expect(r.chainId).toBe(L.chainId);
      expect(r.observedChainId).toBe(L.chainId);
      expect(r.forkBlock).toBe(L.pinnedBlock);
      expect(r.caller.toLowerCase()).toBe(config.identities.agent.toLowerCase());
      expect(r.safe.toLowerCase()).toBe(config.identities.safe.toLowerCase());
      expect(r.roles.toLowerCase()).toBe(config.identities.roles.toLowerCase());
      expect(r.roleKey).toBe(config.identities.roleKey);
      expect(r.value).toBe("0");
      expect(r.operation).toBe("call");
    }
  });

  it("records that the read-only calls left the state unchanged", () => {
    expect(x.stateChecked).toEqual(expect.arrayContaining(["block", "safe WETH", "roles allowance", "agent nonce", "safe nonce"]));
    expect(x.method).toContain("not signed");
  });

  it("gives each control its expected outcome with the expected Roles reason", () => {
    const byId = Object.fromEntries(x.records.map((r) => [r.controlId, r]));
    expect(byId["authorized-swap"]!.outcome).toBe("authorized action succeeded");
    const expected: Record<string, string> = {
      transfer: "TargetAddressNotAllowed",
      "changed-recipient": "ParameterNotAllowed",
      "over-allowance": "AllowanceExceeded",
      approve: "TargetAddressNotAllowed",
      "unapproved-token": "ParameterNotAllowed",
    };
    for (const [control, status] of Object.entries(expected)) {
      const r = byId[control]!;
      expect(r.outcome, control).toBe("expected rejection");
      expect(r.enforcementLayer, control).toBe("roles");
      expect(r.decoded.error, control).toBe("ConditionViolation");
      expect(r.decoded.status, control).toBe(status);
    }
    const over = byId["over-allowance"]!;
    expect(over.expectedInfo).toBe(L.preset.allowanceKey);
    expect(BigInt(over.decoded.args![1]!)).toBe(BigInt(L.preset.allowanceKey));
    expect(byId["changed-recipient"]!.changedField).toBe("recipient");
    expect(byId["unapproved-token"]!.changedField).toBe("path (input token, fee)");
  });

  it("passes the existing verification rule together with its configuration result", () => {
    const v = overallVerification(configurationEvidence(config.result, "recorded-local-fork"), executionEvidence(x));
    expect(v).toEqual({ result: "verified within scope", missing: [] });
  });
});
