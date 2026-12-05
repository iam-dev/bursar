import { describe, expect, it } from "vitest";
import { RECORDED } from "../src/recorded.js";
import { configurationEvidence } from "../src/model.js";
import { type ControlResult, type ExecutionEvidence, NAMED_CONTROLS, overallVerification } from "../src/verification.js";

const rec = (id: string) => RECORDED.find((r) => r.id === id)!;
const demo = rec("demo");
// A local-fork configuration result treated as live local-fork evidence, so compatible execution
// evidence can be built for the positive row. (Execution evidence itself comes in #12.)
const config = configurationEvidence(demo.result, "local-fork");
const ctx = config.context!;
const allExpected: ControlResult[] = NAMED_CONTROLS.map((c) => ({ control: c.id, outcome: c.expected, reasonEstablished: true }));
const exec = (controls: ControlResult[], context = ctx): ExecutionEvidence => ({ context, controls });

describe("overall verification (spec rule table)", () => {
  it("matches, execution missing, scope complete: not verified", () => {
    const v = overallVerification(config, null);
    expect(v.result).toBe("not verified");
    expect(v.missing).toEqual(["no execution-test evidence"]);
  });
  it("matches, every named control as expected, scope complete: verified within scope", () => {
    expect(overallVerification(config, exec(allExpected))).toEqual({ result: "verified within scope", missing: [] });
  });
  it("one control inconclusive: not verified", () => {
    const c = allExpected.map((x) => (x.control === "approve" ? { ...x, outcome: "inconclusive" as const, reasonEstablished: false } : x));
    expect(overallVerification(config, exec(c)).result).toBe("not verified");
  });
  it("an expected rejection without an established reason: not verified", () => {
    const c = allExpected.map((x) => (x.control === "transfer" ? { ...x, reasonEstablished: false } : x));
    expect(overallVerification(config, exec(c)).missing).toEqual(['control "Token transfer": reason not established']);
  });
  it("unexpected success: not verified", () => {
    const c = allExpected.map((x) => (x.control === "changed-recipient" ? { ...x, outcome: "unexpected success" as const } : x));
    expect(overallVerification(config, exec(c)).result).toBe("not verified");
  });
  it("one named control missing (only supplied controls pass): not verified", () => {
    const v = overallVerification(config, exec(allExpected.filter((x) => x.control !== "unapproved-token")));
    expect(v.missing).toEqual(['control "Unapproved token" was not run']);
  });
  it("a control reported twice: not verified", () => {
    expect(overallVerification(config, exec([...allExpected, allExpected[0]!])).result).toBe("not verified");
  });
  it("mismatch, all controls as expected: not verified", () => {
    const m = configurationEvidence(rec("above-budget").result, "local-fork");
    expect(overallVerification(m, exec(allExpected, m.context!)).result).toBe("not verified");
  });
  it("unknown, all controls as expected: not verified", () => {
    const u = configurationEvidence(rec("periodic").result, "local-fork");
    expect(overallVerification(u, exec(allExpected, u.context ?? ctx)).result).toBe("not verified");
  });
  it("scope checks incomplete: not verified", () => {
    const partial = { ...config, checks: config.checks.filter((c) => c.id !== "other-roles") };
    expect(overallVerification(partial, exec(allExpected)).missing).toEqual(['scope check "other-roles" has not passed']);
  });
  it("evidence from another role, agent or block: not verified", () => {
    for (const k of ["roleKey", "agent", "blockHash", "safe", "roles"] as const) {
      const other = { ...ctx, [k]: k === "roleKey" || k === "blockHash" ? `0x${"1".repeat(64)}` : `0x${"2".repeat(40)}` };
      expect(overallVerification(config, exec(allExpected, other)).missing).toEqual([`execution evidence is about a different ${k}`]);
    }
  });
  it("R1: each identity mismatch alone prevents verification (chain, block, role, agent, Safe, module, source)", () => {
    const others: Partial<typeof ctx>[] = [
      { chainId: 1 },
      { blockHash: `0x${"1".repeat(64)}` },
      { roleKey: `0x${"1".repeat(64)}` },
      { agent: `0x${"2".repeat(40)}` },
      { safe: `0x${"2".repeat(40)}` },
      { roles: `0x${"2".repeat(40)}` },
      { source: "public-chain" },
    ];
    for (const o of others) {
      const v = overallVerification(config, exec(allExpected, { ...ctx, ...o }));
      expect(v.result).toBe("not verified");
      expect(v.missing).toEqual([`execution evidence is about a different ${Object.keys(o)[0]}`]);
    }
  });
  it("R1: addresses compared without regard to case only (same identity, checksummed): still verified", () => {
    const upper = { ...ctx, safe: ctx.safe.toLowerCase() as typeof ctx.safe };
    expect(overallVerification(config, exec(allExpected, upper)).result).toBe("verified within scope");
  });
  it("R1: a configuration without a passed chain check has no context: not verified", () => {
    const noChain = configurationEvidence({ ...demo.result, checks: demo.result.checks.map((c) => (c.id === "source" ? { ...c, status: "unknown" as const } : c)) }, "local-fork");
    expect(noChain.context).toBeNull();
    expect(overallVerification({ ...noChain, result: "matches preset" }, exec(allExpected)).result).toBe("not verified");
  });
  it("recorded configuration with live execution evidence: not verified (F2)", () => {
    const recorded = configurationEvidence(demo.result, "recorded-local-fork");
    const v = overallVerification(recorded, exec(allExpected, { ...recorded.context!, source: "public-chain" }));
    expect(v.missing).toEqual(["execution evidence is about a different source"]);
  });
});
