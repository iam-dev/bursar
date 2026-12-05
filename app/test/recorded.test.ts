// #12.3 The recorded bundle (spec 12, F2, F3, F5): configuration and execution evidence from one
// recording run, about the same context, with the outcomes the named controls require.
import { describe, expect, it } from "vitest";
import { L } from "../../inspector/src/literals.js";
import { mapRecords } from "../src/execution.js";
import { configurationEvidence } from "../src/model.js";
import { RECORDED } from "../src/recorded.js";
import { NAMED_CONTROLS, overallVerification } from "../src/verification.js";

it("execution evidence is recorded for demo and after-swap only", () => {
  expect(RECORDED.filter((r) => r.execution).map((r) => r.id)).toEqual(["demo", "after-swap"]);
});

describe.each(["demo", "after-swap"])("recorded execution evidence: %s", (id) => {
  const config = RECORDED.find((r) => r.id === id)!;
  const x = config.execution!;

  it("comes from a recording run without modified sources", () => {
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
      expect(r.value).toBe(0);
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
    const v = overallVerification(configurationEvidence(config.result, "recorded-local-fork"), mapRecords(x).evidence);
    expect(v).toEqual({ result: "verified within scope", missing: [] });
  });
});

// #13: the recorded transition is about one fixture, one mined local-fork transaction and one swap.
describe("recorded revocation (spec 13, F1 to F4)", () => {
  const x = RECORDED.find((r) => r.id === "revocation")!;
  const rv = x.revocation!;
  it("before and after inspect the same Safe, Roles module, role and agent, at later blocks", () => {
    const b = rv.before.result.inspected;
    const a = x.result.inspected;
    expect([a.safe, a.roles, a.roleKey, a.agent]).toEqual([b.safe, b.roles, b.roleKey, b.agent]);
    expect(rv.before.result.result).toBe("matches preset");
    expect(BigInt(x.result.block!.number)).toBeGreaterThan(BigInt(rv.before.result.block!.number));
    expect(rv.transaction.blockHash).toBe(x.result.block!.hash);
  });
  it("the transaction is a local-fork owner transaction that removed exactly this membership (F3)", () => {
    const t = rv.transaction;
    expect(t.network).toBe("local-fork");
    expect(t.from.toLowerCase()).toBe(x.identities.owner.toLowerCase());
    expect(t.to.toLowerCase()).toBe(x.identities.safe.toLowerCase());
    expect(t.safeExecution).toBe("ExecutionSuccess");
    expect(t.assignRoles).toEqual({ module: x.identities.agent, roleKeys: [x.identities.roleKey], memberOf: [false] });
    expect([BigInt(t.membershipWord.before), BigInt(t.membershipWord.after)]).toEqual([1n, 0n]);
    expect(t.agentModuleEnabledAfter).toBe(true);
  });
  it("the swap after revocation is the authorized swap byte for byte, at the AFTER block", () => {
    const before = rv.before.execution.records.find((r) => r.controlId === "authorized-swap")!;
    const after = rv.after.records[0]!;
    expect(rv.after.records).toHaveLength(1);
    expect(after.calldata).toBe(before.calldata);
    expect(after.blockHash).toBe(x.result.block!.hash);
    expect(after.source).toBe("local-fork");
    expect(after.expected).toBe("RolesRejection(NoMembership)");
  });
  it("names what stayed equal (F4)", () => {
    expect(rv.unchanged.reads.map(([l]) => l)).toEqual(expect.arrayContaining(["safe WETH", "safe USDC", "roles allowance", "permit2 allowance", "erc20 allowance to Permit2"]));
    expect(rv.unchanged.checks).toEqual(expect.arrayContaining(["grants", "allowance", "approvals"]));
  });
});

describe("recorded drift (spec 15, A1 to A5, F1, F3)", () => {
  const x = RECORDED.find((r) => r.id === "drift")!;
  const d = x.drift!;
  it("before and after inspect the same Safe, Roles module, role and agent; after is at the transaction's block (A1)", () => {
    const b = d.before.result.inspected;
    const a = x.result.inspected;
    expect([a.safe, a.roles, a.roleKey, a.agent]).toEqual([b.safe, b.roles, b.roleKey, b.agent]);
    expect(d.before.result.result).toBe("matches preset");
    expect(BigInt(x.result.block!.number)).toBeGreaterThan(BigInt(d.before.result.block!.number));
    expect(d.transaction.blockHash).toBe(x.result.block!.hash);
    for (const r of d.before.execution.records) expect(r.blockHash).toBe(d.before.result.block!.hash);
  });
  it("the transaction is a local-fork owner transaction that set exactly this allowance to 0.10 WETH, one-off (A2)", () => {
    const t = d.transaction;
    expect(t.network).toBe("local-fork");
    expect(t.from.toLowerCase()).toBe(x.identities.owner.toLowerCase());
    expect(t.to.toLowerCase()).toBe(x.identities.safe.toLowerCase());
    expect(t.safeExecution).toBe("ExecutionSuccess");
    expect(t.setAllowance).toMatchObject({ balance: "100000000000000000", refill: "0", period: "0" });
    expect(t.allowanceBalance).toEqual({ before: "50000000000000000", after: "100000000000000000" });
  });
  it("after is permission mismatch from allowance-above-budget, not unknown (A3)", () => {
    expect(x.result.result).toBe("permission mismatch");
    expect(x.result.reasons.map((r) => r.code)).toEqual(["allowance-above-budget"]);
  });
  it("the allowance is the only permission-policy change; funding and approvals still at 0.05 WETH (F1, F3)", () => {
    expect(d.unchanged.reads.map(([l]) => l)).toEqual(expect.arrayContaining(["safe WETH", "permit2 allowance", "erc20 allowance to Permit2"]));
    expect(d.unchanged.reads.map(([l]) => l)).not.toContain("roles allowance");
    expect(d.unchanged.checks).toEqual(["roles-wiring", "agent", "grants", "approvals", "other-roles"]);
    expect(d.constraints).toEqual({ safeWeth: "50000000000000000", erc20Approval: "50000000000000000", permit2Approval: "50000000000000000" });
  });
});
