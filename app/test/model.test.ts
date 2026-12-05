import { describe, expect, it } from "vitest";
import { buildModel } from "../src/model.js";
import { RECORDED } from "../src/recorded.js";

const rec = (id: string) => RECORDED.find((r) => r.id === id)!;
const model = (id: string) => buildModel(rec(id).result, rec(id));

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
  it("demo: matches preset, plain summary, execution not evaluated, not verified", () => {
    const m = model("demo");
    expect(m.source.label).toBe("Recorded local-fork evidence · not a live read");
    expect(m.configuration).toMatchObject({ tone: "match", label: "Matches preset" });
    expect(m.summary.established).toBe(true);
    expect(m.summary.lines.join(" ")).toContain("0.05 WETH in total");
    expect(m.summary.lines.join(" ")).toContain("Remaining allowance: 0.05 WETH");
    expect(m.execution.label).toBe("Not evaluated");
    expect(m.overall.label).toBe("Not verified");
    expect(m.overall.verification.missing).toEqual(["no execution-test evidence"]);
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
