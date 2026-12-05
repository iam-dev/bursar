// #10.5 Regression cases (docs/specs/10-inspector.md, "Regression cases"). Every variant is a
// registered fixture, so its result comes from its own modification; the expected reason codes
// are asserted, not only the result.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Address, type Hex, encodeAbiParameters, pad } from "viem";
import { beforeAll, describe, expect, inject, it } from "vitest";
import { inspect } from "../src/inspect.js";
import { L } from "../src/literals.js";
import type { Registration } from "../src/registry.js";
import { type Eip1193, httpRpc } from "../src/rpc.js";
import type { ConfigurationResult, InspectionResult } from "../src/types.js";
import { withFault } from "./faults.js";
import { buildRegistry, readFixtures } from "./fixtures.js";

const url = inject("rpcUrl");
const rpc = httpRpc(url);
const fx = readFixtures();
let registry: Registration[];

beforeAll(async () => {
  registry = await buildRegistry(rpc);
});

const reg = (name: string) => registry.find((r) => r.name === name)!;
const codes = (r: InspectionResult) => [...new Set(r.reasons.map((x) => x.code))].sort();
const run = (name: string, o: { rpc?: Eip1193; registry?: Registration[] } = {}) =>
  inspect({ rpc: o.rpc ?? rpc, safe: fx[name]!.safe, registry: o.registry ?? registry });

function expectOnly(r: InspectionResult, result: ConfigurationResult, expected: string[]) {
  expect(codes(r), JSON.stringify(r.reasons, null, 1)).toEqual([...expected].sort());
  expect(r.result).toBe(result);
  expect(r.overallVerification).toBe("not established");
  expect(r.executionEvidence).toBe("not evaluated");
}

describe("matches preset", () => {
  it("demo Safe", async () => {
    const r = await run("demo");
    expectOnly(r, "matches preset", []);
    expect(r.warnings).toEqual([]);
    expect(r.checks.map((c) => c.status).every((s) => s === "pass")).toBe(true);
    expect(r.otherRoles).toEqual([]);
    expect(r.block?.number).toMatch(/^\d+$/);
    expect(r.block?.hash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(r.source).toBe("local-fork");
    expect(r.inspected.roleKey).toBe(registry[0]!.roleKey);
    expect(r.executionEvidence).toBe("not evaluated");
    expect(r.overallVerification).toBe("not established");
    expect(r.operationalState.effectiveAllowanceWei).toBe("50000000000000000");
    expect(r.operationalState.storedAllowance?.balanceWei).toBe("50000000000000000");
  });

  it("demo after a 0.01 WETH swap by the agent: remaining 0.04 WETH", async () => {
    const r = await run("after-swap");
    expectOnly(r, "matches preset", []);
    expect(r.operationalState.effectiveAllowanceWei).toBe("40000000000000000");
    expect(r.operationalState.storedAllowance).toMatchObject({ balanceWei: "40000000000000000", refillWei: "0", period: "0" });
    expect(r.operationalState.safeWethWei).toBe("40000000000000000");
    expect(BigInt(r.operationalState.safeUsdcUnits!)).toBeGreaterThan(0n);
  });

  it("expired Permit2 approval: match with a prominent warning", async () => {
    const r = await run("permit2-expired");
    expectOnly(r, "matches preset", []);
    expect(r.operationalState.permit2Expired).toBe(true);
    expect(r.warnings.map((w) => w.code)).toContain("permit2-expired");
  });

  it("target revoked then scoped again; function revoked then scoped again with the same tree", async () => {
    expectOnly(await run("rescoped"), "matches preset", []);
  });
});

describe("permission mismatch", () => {
  it("target revoked: the function scope stays in storage but is not in effect", async () => {
    const r = await run("target-revoked");
    expectOnly(r, "permission mismatch", ["no-grant", "router-not-scoped", "execute-not-scoped"]);
    expect(r.warnings.map((w) => w.code)).toContain("dormant-scope");
  });

  it("wrong role key with the identical tree", async () => {
    const r = await run("wrong-role-key");
    expect(r.result).toBe("permission mismatch");
    expect(codes(r)).toEqual(expect.arrayContaining(["no-grant", "agent-not-member", "agent-other-role", "shared-allowance-key"]));
    expect(r.reasons.every((x) => x.severity === "mismatch")).toBe(true);
  });

  it("correct role key, wrong agent", async () => {
    const r = await run("wrong-agent");
    expectOnly(r, "permission mismatch", ["agent-not-member", "agent-not-enabled", "extra-member"]);
  });

  it("extra owner", async () => expectOnly(await run("extra-owner"), "permission mismatch", ["safe-owners"]));
  it("two owners with threshold 2", async () => expectOnly(await run("two-owners-threshold-2"), "permission mismatch", ["safe-owners", "safe-threshold"]));
  it("extra Safe module", async () => expectOnly(await run("extra-module"), "permission mismatch", ["safe-modules"]));
  it("guard set", async () => expectOnly(await run("guard"), "permission mismatch", ["safe-guard"]));
  it("allowance above budget", async () => expectOnly(await run("allowance-above-budget"), "permission mismatch", ["allowance-above-budget"]));
  it("agent holds another role", async () => {
    const r = await run("agent-other-role");
    expectOnly(r, "permission mismatch", ["agent-other-role"]);
    expect(r.otherRoles).toHaveLength(1);
  });
  it("second member of the role", async () => expectOnly(await run("second-member"), "permission mismatch", ["extra-member"]));
  it("default role for the agent", async () => expectOnly(await run("default-role"), "permission mismatch", ["agent-default-role"]));
  it("extra target", async () => expectOnly(await run("extra-target"), "permission mismatch", ["extra-target"]));
  it("extra function", async () => expectOnly(await run("extra-function"), "permission mismatch", ["extra-function"]));
  it("execute allowed as wildcard", async () => expectOnly(await run("execute-wildcard"), "permission mismatch", ["execute-wildcard", "stored-header-differs"]));
  it("another role's tree uses the allowance key", async () => {
    const r = await run("other-role-uses-allowance-key");
    expectOnly(r, "permission mismatch", ["shared-allowance-key"]);
    expect(r.otherRoles[0]?.members).toHaveLength(1);
  });
  it("ERC-20 approval above budget", async () => expectOnly(await run("erc20-above-budget"), "permission mismatch", ["erc20-approval-above-budget"]));
});

describe("unknown", () => {
  it("unregistered copy of the demo", async () => {
    const r = await run("demo-copy", { registry: registry.filter((x) => x.name !== "demo-copy") });
    expectOnly(r, "unknown", ["unregistered"]);
    expect(r.checks).toHaveLength(1);
  });

  it("periodic refill: stored record shown, effective allowance unknown", async () => {
    const r = await run("periodic-refill");
    expectOnly(r, "unknown", ["periodic-allowance", "allowance-max-refill"]);
    expect(r.operationalState.effectiveAllowanceWei).toBeNull();
    expect(r.operationalState.storedAllowance).toMatchObject({ balanceWei: "50000000000000000", refillWei: "10000000000000000", period: "86400" });
    expect(r.warnings.map((w) => w.code)).toContain("effective-allowance-unknown");
  });

  it("another role with a tree other than the preset's: unknown", async () => {
    const r = await run("other-role-other-tree");
    expectOnly(r, "unknown", ["other-role-conditions-unverified"]);
    expect(r.otherRoles).toHaveLength(1);
  });
  it("contract agent", async () => expectOnly(await run("contract-agent"), "unknown", ["contract-agent"]));
  it("unwrapper set", async () => expectOnly(await run("unwrapper"), "unknown", ["unwrapper-set"]));

  it("agent with an EIP-7702 delegation", async () => {
    const delegated = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as Address; // has a delegation on Base at the pinned block
    const r = await run("demo", { registry: [{ ...reg("demo"), agent: delegated }] });
    expect(codes(r)).toContain("agent-7702-delegation");
    expect(r.result).toBe("unknown");
  });

  it("wrong creation block, either side", async () => {
    for (const d of [-1n, 1n]) {
      const r = await run("demo", { registry: [{ ...reg("demo"), rolesCreationBlock: reg("demo").rolesCreationBlock + d }] });
      expect(codes(r)).toContain("history-not-from-creation");
      expect(r.result).toBe("unknown");
    }
  });

  it("public-chain registration on a local fork, with one provider", async () => {
    const r = await run("demo", { registry: [{ ...reg("demo"), source: "public-chain" }] });
    expectOnly(r, "unknown", ["source-mismatch", "history-single-provider"]);
  });

  it("changed USDC implementation", async () => {
    const snap = await rpc.request({ method: "evm_snapshot", params: [] });
    try {
      await rpc.request({ method: "anvil_setStorageAt", params: [L.contracts.usdc.address, L.usdcImplementationSlot, pad(L.contracts.weth.address, { size: 32 })] });
      await rpc.request({ method: "evm_mine", params: [] });
      const r = await run("demo");
      expectOnly(r, "unknown", ["usdc-implementation-changed"]);
    } finally {
      expect(await rpc.request({ method: "evm_revert", params: [snap] })).toBe(true);
    }
  });
});

describe("unknown: missing, malformed or inconsistent evidence", () => {
  it("block hash changes during the inspection", async () => {
    // The pinned block is the first answer to "latest"; any later read of that number answers another hash.
    let pinned: string | undefined;
    const changing = withFault(rpc, async (m, p, call) => {
      const r = (await call()) as Record<string, unknown>;
      if (m !== "eth_getBlockByNumber") return r;
      if (p[0] === "latest") {
        pinned = r.number as string;
        return r;
      }
      if (p[0] === pinned) return { ...r, hash: `0x${"ab".repeat(32)}` };
      return r;
    });
    const r = await run("demo", { rpc: changing });
    expect(codes(r)).toContain("block-changed");
    expect(r.result).toBe("unknown");
  });

  it("storage at the block unavailable (provider refuses the block-hash form)", async () => {
    const r = await run("demo", {
      rpc: withFault(rpc, async (m, _p, call) => {
        if (m === "eth_getStorageAt") throw new Error("historical state unavailable");
        return call();
      }),
    });
    expect(r.result).toBe("unknown");
    expect(codes(r)).toContain("rpc-error");
    expect(r.reasons.every((x) => x.severity === "unknown")).toBe(true);
  });

  it("truncated storage word: unknown, never padded", async () => {
    const r = await run("demo", {
      rpc: withFault(rpc, async (m, _p, call, n) => (m === "eth_getStorageAt" && n === 1 ? "0x01" : call())),
    });
    expect(r.result).toBe("unknown");
    expect(codes(r)).toContain("malformed-response");
  });

  it("agent's membership of another role missing from the events: storage disagrees", async () => {
    const assign = L.events.AssignRoles!.topic.toLowerCase();
    const r = await run("wrong-role-key", {
      rpc: logsFault((l) => l.filter((x) => (x.topics as Hex[])[0]?.toLowerCase() !== assign)),
    });
    expect(r.result).toBe("unknown");
    expect(r.reasons.some((x) => x.code === "replay-storage-disagree" && x.message.includes("membership"))).toBe(true);
  });

  it("malformed response", async () => {
    const r = await run("demo", {
      rpc: withFault(rpc, async (m, _p, call, n) => (m === "eth_call" && n === 3 ? "0xzz" : call())),
    });
    expect(r.result).toBe("unknown");
    expect(codes(r)).toContain("malformed-response");
  });

  const logsFault = (edit: (logs: Record<string, unknown>[]) => Record<string, unknown>[]) =>
    withFault(rpc, async (m, _p, call) => {
      const r = await call();
      return m === "eth_getLogs" && Array.isArray(r) && r.length > 0 ? edit(r as Record<string, unknown>[]) : r;
    });

  it("a log dropped", async () => {
    const r = await run("demo", { rpc: logsFault((l) => l.slice(0, -1)) });
    expect(r.result).toBe("unknown");
    expect(codes(r)).toContain("replay-storage-disagree");
  });

  it("a log duplicated", async () => {
    const r = await run("demo", { rpc: logsFault((l) => [...l, l[l.length - 1]!]) });
    expectOnly(r, "unknown", ["history-inconsistent"]);
  });

  it("an unknown event", async () => {
    const r = await run("demo", {
      rpc: logsFault((l) => l.map((x, i) => (i === l.length - 1 ? { ...x, topics: [`0x${"11".repeat(32)}`] } : x))),
    });
    expectOnly(r, "unknown", ["unknown-event"]);
  });

  it("a log from another emitter", async () => {
    const r = await run("demo", { rpc: logsFault((l) => l.map((x, i) => (i === 3 ? { ...x, address: L.contracts.weth.address } : x))) });
    expectOnly(r, "unknown", ["history-inconsistent"]);
  });

  it("event and storage disagree (allowance balance in the event changed)", async () => {
    const setAllowance = L.events.SetAllowance!.topic.toLowerCase();
    const r = await run("demo", {
      rpc: logsFault((l) =>
        l.map((x) => {
          const t = (x.topics as Hex[])[0]?.toLowerCase();
          if (t !== setAllowance) return x;
          const data = x.data as Hex;
          const changed = encodeAbiParameters([{ type: "uint128" }], [1n]);
          return { ...x, data: `${data.slice(0, 66)}${changed.slice(2)}${data.slice(130)}` };
        }),
      ),
    });
    expect(r.result).toBe("unknown");
    expect(codes(r)).toContain("replay-storage-disagree");
  });

  it("a mismatch together with missing evidence: unknown, the mismatch kept", async () => {
    const r = await run("extra-owner", {
      rpc: withFault(rpc, async (m, _p, call) => {
        if (m === "eth_getLogs") throw new Error("range unavailable");
        return call();
      }),
    });
    expect(r.result).toBe("unknown");
    expect(codes(r)).toEqual(expect.arrayContaining(["safe-owners", "rpc-error"]));
    expect(r.reasons.find((x) => x.code === "safe-owners")?.severity).toBe("mismatch");
  });
});

describe("CLI", () => {
  it("prints the summary and writes schema v1 JSON for the demo fixture", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    const build = spawnSync("npx", ["tsc", "-p", "tsconfig.json"], { cwd: root, encoding: "utf8" });
    expect(build.status, build.stdout + build.stderr).toBe(0);
    const dir = mkdtempSync(join(tmpdir(), "bursar-cli-"));
    const regFile = join(dir, "registry.json");
    writeFileSync(regFile, JSON.stringify([{ ...reg("demo"), rolesCreationBlock: reg("demo").rolesCreationBlock.toString() }]));
    const out = join(dir, "result.json");
    const p = spawnSync("node", ["dist/cli.js", "--rpc", url, "--safe", fx.demo!.safe, "--registry", regFile, "--out", out], { cwd: root, encoding: "utf8" });
    expect(p.status, p.stderr).toBe(0);
    expect(p.stdout).toContain("Configuration match: MATCHES PRESET");
    expect(p.stdout).toContain("execution tests not evaluated; overall verification not established");
    const j = JSON.parse(readFileSync(out, "utf8")) as InspectionResult;
    expect(j.schemaVersion).toBe(1);
    expect(j.evidenceType).toBe("configuration");
    expect(j.source).toBe("local-fork");
    expect(j.result).toBe("matches preset");
  });
});
