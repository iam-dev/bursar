import { beforeAll, describe, expect, inject, it } from "vitest";
import { inspect } from "../src/inspect.js";
import type { Registration } from "../src/registry.js";
import { httpRpc } from "../src/rpc.js";
import type { InspectionResult } from "../src/types.js";
import { buildRegistry, readFixtures } from "./fixtures.js";

const rpc = httpRpc(inject("rpcUrl"));
let registry: Registration[];
const fx = readFixtures();

beforeAll(async () => {
  registry = await buildRegistry(rpc);
});

const codes = (r: InspectionResult) => r.reasons.map((x) => x.code).sort();
const run = (name: string, reg = registry) => inspect({ rpc, safe: fx[name]!.safe, registry: reg });

describe("demo fixture (local fork)", () => {
  it("matches preset, with the block, role and scope stated", async () => {
    const r = await run("demo");
    expect(r.reasons).toEqual([]);
    expect(r.result).toBe("matches preset");
    expect(r.source).toBe("local-fork");
    expect(r.block?.hash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(r.inspected.roleKey).toBe(registry[0]!.roleKey);
    expect(r.executionEvidence).toBe("not evaluated");
    expect(r.overallVerification).toBe("not established");
    expect(r.checks.every((c) => c.status === "pass")).toBe(true);
    expect(r.operationalState.effectiveAllowanceWei).toBe("50000000000000000");
    expect(r.operationalState.storedAllowance?.balanceWei).toBe("50000000000000000");
    expect(r.warnings).toEqual([]);
  });
});
