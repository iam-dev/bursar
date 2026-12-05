import { describe, expect, it } from "vitest";
import { DRIFT_STATEMENT, buildModel } from "../src/model.js";
import { RECORDED } from "../src/recorded.js";

const rec = (id: string) => RECORDED.find((r) => r.id === id)!;
const model = (id: string) => buildModel(rec(id).result, rec(id), rec(id).execution ?? null);

describe("recorded evidence provenance (F1)", () => {
  it("every recording names its commit, block and identities, from an actual run", () => {
    for (const r of RECORDED) {
      expect(r.kind).toBe("recorded-local-fork");
      expect(r.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(r.inspectorSourceModified).toBe(false);
      expect(r.result.schemaVersion).toBe(1);
      expect(r.identities.safe).toBe(r.result.inspected.safe);
      if (r.registered) {
        expect(r.result.block?.hash).toMatch(/^0x[0-9a-f]{64}$/);
        // The block read is the fork's state after the fixtures, not the pinned upstream block.
        expect(BigInt(r.result.block!.number)).toBeGreaterThan(BigInt(r.upstreamForkBlock));
        expect(r.result.inspected.roleKey).toBe(r.identities.roleKey);
      }
    }
  });
});

describe("screen model", () => {
  it("demo: matches preset, plain summary, six controls as expected, verified at the recorded block only", () => {
    const m = model("demo");
    expect(m.source.label).toBe("Recorded local-fork evidence · not a live read");
    expect(m.configuration).toMatchObject({ tone: "match", label: "Matches preset" });
    expect(m.summary.established).toBe(true);
    expect(m.summary.lines.join(" ")).toContain("0.05 WETH in total");
    expect(m.summary.lines.join(" ")).toContain("Remaining allowance: 0.05 WETH");
    expect(m.level?.id).toBe("C");
    expect(m.execution).toMatchObject({ tone: "match", label: "All required outcomes established" });
    expect(m.execution.lines[0]).toBe("6/6 controls with the expected outcome and an established reason.");
    expect(m.execution.lines[1]).toContain("not signed by the agent's key");
    expect(m.controls?.map((c) => [c.id, c.outcome, c.asExpected])).toEqual([
      ["authorized-swap", "authorized action succeeded", true],
      ["transfer", "expected rejection", true],
      ["changed-recipient", "expected rejection", true],
      ["over-allowance", "expected rejection", true],
      ["approve", "expected rejection", true],
      ["unapproved-token", "expected rejection", true],
    ]);
    expect(m.overall).toMatchObject({ tone: "match", label: "Verified within scope", qualifier: "At the recorded local-fork block only" });
    expect(m.overall.lines.join(" ")).toContain("Does not establish the current permissions of a public Safe");
  });
  it("demo without execution evidence: not verified, execution not run", () => {
    const m = buildModel(rec("demo").result, rec("demo"));
    expect(m.execution.label).toBe("Not run");
    expect(m.controls).toBeNull();
    expect(m.overall.verification.missing).toEqual(["no execution-test evidence"]);
  });
  it("a live read names no level and shows no recorded controls", () => {
    const m = buildModel({ ...rec("demo").result, source: "public-chain" } as never, null);
    expect(m.level).toBeNull();
    expect(m.controls).toBeNull();
    expect(m.execution.lines[0]).toContain("level B");
  });
  it("after swap: remaining 0.04 WETH", () => {
    expect(model("after-swap").summary.lines.join(" ")).toContain("Remaining allowance: 0.04 WETH");
  });
  it("mismatch: red card with the reason; the summary is not established", () => {
    const m = model("above-budget");
    expect(m.configuration.tone).toBe("mismatch");
    expect(m.summary.established).toBe(false);
    expect(m.summary.lines.join(" ")).not.toContain("may swap");
    expect(m.overall.label).toBe("Not verified");
  });
  it("unknown (periodic, unregistered): amber card, nothing described as authorized", () => {
    for (const id of ["periodic", "unregistered"]) {
      const m = model(id);
      expect(m.configuration).toMatchObject({ tone: "unknown", label: "Unknown" });
      expect(m.summary.established).toBe(false);
      expect(m.overall.label).toBe("Not verified");
    }
  });
  it("the card state follows the result and status, not the detail text", () => {
    const r = structuredClone(rec("demo").result);
    for (const c of r.checks) c.detail = "mismatch unknown fail";
    expect(buildModel(r, rec("demo")).configuration.tone).toBe("match");
  });
});

// The classifier's own decisions (wrong status, downstream failure, no baseline, wrong allowance
// key) are tested in Solidity (test/Classifier.t.sol, test/ClassifierInfo.t.sol). Here: a record
// with such an outcome, or an incompatible or incomplete bundle, never yields a verified role.
describe("execution evidence that does not support verification", () => {
  const base = () => structuredClone(rec("demo").execution!);
  const run = (x: ReturnType<typeof base>) => buildModel(rec("demo").result, rec("demo"), x);
  const set = (x: ReturnType<typeof base>, id: string, outcome: string, cause: string) => {
    const r = x.records.find((y) => y.controlId === id)!;
    r.outcome = outcome as never;
    r.cause = cause;
  };

  it("wrong rejection reason (classified inconclusive): not verified, amber", () => {
    const x = base();
    set(x, "transfer", "inconclusive", "Roles ConditionViolation(FunctionNotAllowed), not the result this control tests");
    const m = run(x);
    expect(m.overall.verification.missing).toEqual(['control "Token transfer": inconclusive, expected expected rejection']);
    expect(m.execution.tone).toBe("unknown");
    expect(m.controls!.find((c) => c.id === "transfer")!.cause).toContain("FunctionNotAllowed");
  });
  it("downstream failure instead of the Roles rejection: not verified", () => {
    const x = base();
    set(x, "unapproved-token", "inconclusive", "Roles allowed the call; downstream failure, cause not established");
    expect(run(x).overall.label).toBe("Not verified");
  });
  it("missing positive baseline: the swap control is reported as not run", () => {
    const x = base();
    x.records = x.records.filter((r) => r.controlId !== "authorized-swap");
    set(x, "changed-recipient", "inconclusive", "Roles ConditionViolation(ParameterNotAllowed) but not attributable: no baseline record");
    const m = run(x);
    expect(m.overall.verification.missing).toContain('control "Authorized swap" was not run');
    expect(m.controls![0]).toMatchObject({ outcome: "not run", asExpected: false, record: null });
  });
  it("wrong allowance key (classified inconclusive): not verified", () => {
    const x = base();
    set(x, "over-allowance", "inconclusive", "rejected by Roles ConditionViolation(AllowanceExceeded), but its info argument is not the expected allowance key");
    expect(run(x).overall.verification.missing).toEqual(['control "Over the allowance": inconclusive, expected expected rejection']);
  });
  it("unexpected success: red execution card", () => {
    const x = base();
    set(x, "approve", "unexpected success", "the call executed although a rejection was expected");
    const m = run(x);
    expect(m.execution.tone).toBe("mismatch");
    expect(m.overall.label).toBe("Not verified");
  });
  it("missing control: not verified", () => {
    const x = base();
    x.records = x.records.filter((r) => r.controlId !== "approve");
    expect(run(x).overall.verification.missing).toEqual(['control "Token approval" was not run']);
  });
  it("incompatible evidence: another block for the whole bundle", () => {
    const x = base();
    for (const r of x.records) r.blockHash = `0x${"ab".repeat(32)}`;
    expect(run(x).overall.verification.missing).toEqual(["execution evidence is about a different blockHash"]);
  });
  it("incompatible evidence: one record from another block counts as inconclusive", () => {
    const x = base();
    x.records[3]!.blockHash = `0x${"ab".repeat(32)}`;
    const m = run(x);
    expect(m.overall.verification.missing).toEqual(['control "Over the allowance": inconclusive, expected expected rejection']);
    expect(m.controls![3]!.cause).toContain("not about the same evidence context (different blockHash)");
  });
  it("a record whose source is not local-fork is inconclusive and prevents verification", () => {
    const x = base();
    x.records[2]!.source = "selftest (no fork)";
    const m = run(x);
    expect(m.overall.verification.missing).toEqual(['control "Changed recipient": inconclusive, expected expected rejection']);
    expect(m.controls![2]!.cause).toContain('record source is "selftest (no fork)", not "local-fork"');
  });
  it("a node that reported another chain: inconclusive", () => {
    const x = base();
    x.records[1]!.observedChainId = 1;
    expect(run(x).overall.label).toBe("Not verified");
  });
  it("after-swap execution evidence against the demo configuration: incompatible", () => {
    const m = buildModel(rec("demo").result, rec("demo"), rec("after-swap").execution!);
    expect(m.overall.verification.missing[0]).toMatch(/^execution evidence is about a different (safe|roles)/);
  });
  it("modified cases stay not verified", () => {
    for (const id of ["above-budget", "periodic", "unregistered"]) expect(model(id).overall.label).toBe("Not verified");
  });
});

// #13 (spec 13, F1 to F5): one fixture before and after the owner removed the agent's membership.
describe("revocation", () => {
  const r = () => rec("revocation");
  it("AFTER is the current verdict: mismatch, not verified, the same swap rejected with NoMembership", () => {
    const m = model("revocation");
    expect(m.configuration.tone).toBe("mismatch");
    expect(m.result.reasons.map((x) => x.code)).toEqual(["agent-not-member"]);
    expect(m.overall.label).toBe("Not verified");
    expect(m.controls).toBeNull();
    expect(m.execution).toMatchObject({ tone: "match", label: "Previously authorized swap rejected" });
    expect(m.execution.lines.join(" ")).toContain("not evidence for a verified role");
    expect(m.revocation!.after.swap!.result).toEqual({ control: "revoked-swap", outcome: "expected rejection", reasonEstablished: true });
    expect(m.revocation!.after.swap!.record.decoded.error).toBe("NoMembership");
    expect(m.revocation!.statement).toBe("Agent membership revoked. The underlying permission configuration remains stored.");
  });
  it("BEFORE was verified at its own block, and that verification does not carry over (F5)", () => {
    const v = model("revocation").revocation!;
    expect(v.before.overall.label).toBe("Verified within scope");
    expect(v.before.swap?.outcome).toBe("authorized action succeeded");
    expect(Number(v.after.block.replace(/,/g, ""))).toBeGreaterThan(Number(v.before.block.replace(/,/g, "")));
    expect(v.invalidated).toContain("execution evidence is about a different blockHash");
  });
  it("the BEFORE controls, given directly for the AFTER state, never verify it", () => {
    const m = buildModel(r().result, { ...r(), revocation: undefined }, r().revocation!.before.execution);
    expect(m.overall.label).toBe("Not verified");
    expect(m.overall.verification.missing).toContain("execution evidence is about a different blockHash");
  });
  it("a revoked swap that executed is shown as unexpected success and the role stays not verified", () => {
    const x = structuredClone(r());
    x.revocation!.after.records[0]!.outcome = "unexpected success";
    const m = buildModel(x.result, x);
    expect(m.execution.tone).toBe("mismatch");
    expect(m.revocation!.after.asExpected).toBe(false);
    expect(m.overall.label).toBe("Not verified");
  });
});

describe("drift", () => {
  const r = () => rec("drift");
  it("AFTER is the current verdict: permission mismatch and not verified; no controls after the change", () => {
    const m = model("drift");
    expect(m.configuration.tone).toBe("mismatch");
    expect(m.overall.label).toBe("Not verified");
    expect(m.controls).toBeNull();
    expect(m.execution).toMatchObject({ tone: "neutral", label: "Not run after the change" });
    expect(m.drift!.statement).toBe(DRIFT_STATEMENT);
    expect(m.drift!.after.reasons).toEqual(["allowance-above-budget"]);
    expect([m.drift!.before.allowance, m.drift!.after.allowance]).toEqual(["0.05 WETH", "0.1 WETH"]);
  });
  it("BEFORE was verified at its own block, and that verification does not carry over (A4)", () => {
    const v = model("drift").drift!;
    expect(v.before.overall.label).toBe("Verified within scope");
    expect(Number(v.after.block.replace(/,/g, ""))).toBeGreaterThan(Number(v.before.block.replace(/,/g, "")));
    expect(v.invalidated).toContain("execution evidence is about a different blockHash");
  });
  it("the BEFORE controls, given directly for the AFTER state, never verify it", () => {
    const m = buildModel(r().result, { ...r(), drift: undefined }, r().drift!.before.execution);
    expect(m.overall.label).toBe("Not verified");
  });
  it("says funding and approvals still constrain input to at most 0.05 WETH, without an execution claim (F3)", () => {
    const c = model("drift").drift!.constraint;
    expect(c).toContain("at most 0.05 WETH");
    expect(c).toContain("does not raise the input currently available");
    // Case-sensitive: "Safe" is the product name; "safe" as a claim is not allowed.
    expect(c).not.toMatch(/[Gg]uarantee|will execute|\bsafe\b|[Ss]ecure/);
  });
});

