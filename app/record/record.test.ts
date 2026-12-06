// Writes src/recorded/*.json from actual inspector runs on the local fork (F1). Each file carries
// the source commit, the block number and hash the inspector actually read (not the pinned upstream
// fork block, which predates the fixture transactions), and the inspected identities.
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { expect, inject, it } from "vitest";
import { inspect } from "../../inspector/src/inspect.js";
import { L } from "../../inspector/src/literals.js";
import type { Registration } from "../../inspector/src/registry.js";
import { httpRpc } from "../../inspector/src/rpc.js";
import { buildRegistry, readFixtures } from "../../inspector/test/fixtures.js";
import type { Address } from "viem";
import type { RecordedInspection } from "../src/recorded.js";
import { simulateControls } from "./execution.js";
import { recordDrift } from "./drift.js";
import { recordRevocation } from "./revocation.js";

// `controls`: #12 (spec 12, F2): the six named controls are simulated in this same run, at the block
// the inspector read, and written next to the configuration result.
const CASES: { id: string; fixture: string; title: string; registered: boolean; expected: string; controls?: true }[] = [
  { id: "demo", fixture: "demo", title: "Demo Safe as configured", registered: true, expected: "matches preset", controls: true },
  { id: "after-swap", fixture: "after-swap", title: "Demo Safe after one 0.01 WETH swap by the agent", registered: true, expected: "matches preset", controls: true },
  { id: "above-budget", fixture: "allowance-above-budget", title: "Modified: allowance above the budget", registered: true, expected: "permission mismatch" },
  { id: "periodic", fixture: "periodic-refill", title: "Modified: periodic refill (unsupported)", registered: true, expected: "unknown" },
  { id: "unregistered", fixture: "demo", title: "A Safe outside the supported demonstration", registered: false, expected: "unknown" },
];

const REVOCATION = { id: "revocation", fixture: "revocation", title: "Demo Safe before and after the owner revoked the agent's membership" };
const DRIFT = { id: "drift", fixture: "drift", title: "Demo Safe before and after the owner raised the role's allowance to 0.10 WETH" };

// #15 (spec 15, D6): BURSAR_RECORD_OUT=<dir> writes the records there instead of over the committed
// ones (the replays); default: src/recorded/.
const OUT = process.env.BURSAR_RECORD_OUT;
const write = (id: string, out: unknown) => writeFileSync(OUT ? `${OUT}/${id}.json` : new URL(`../src/recorded/${id}.json`, import.meta.url), `${JSON.stringify(out, null, 2)}\n`);

it("records the demonstration results from the local fork", async () => {
  const rpc = httpRpc(inject("rpcUrl"));
  const registry = await buildRegistry(rpc);
  const fx = readFixtures();
  const commit = execSync("git rev-parse HEAD").toString().trim();
  const dirty = execSync("git status --porcelain -- ../inspector ../script ../src").toString().trim() !== "";
  // BURSAR_RECORD_ONLY=revocation records that case alone and leaves the other committed records
  // (and their commits and blocks) as they are.
  const only = process.env.BURSAR_RECORD_ONLY;
  for (const c of only ? CASES.filter((x) => x.id === only) : CASES) {
    const reg: Registration[] = c.registered ? registry : [];
    const result = await inspect({ rpc, safe: fx[c.fixture]!.safe, registry: reg });
    expect(result.result, c.id).toBe(c.expected);
    const entry = registry.find((r) => r.name === c.fixture)!;
    const out: RecordedInspection = {
      kind: "recorded-local-fork",
      id: c.id,
      title: c.title,
      fixture: c.fixture,
      registered: c.registered,
      commit,
      inspectorSourceModified: dirty,
      upstreamForkBlock: String(L.pinnedBlock),
      recordedAt: new Date().toISOString(),
      identities: { safe: entry.safe, roles: entry.roles, roleKey: entry.roleKey, agent: entry.agent, owner: entry.owner },
      result,
    };
    if (c.controls) {
      const i = result.inspected;
      if (!result.block || !i.roleKey || !i.roles || !i.agent) throw new Error(`${c.id}: no role or block to simulate at`);
      const sim = await simulateControls(inject("rpcUrl"), rpc, c.id, { safe: i.safe, roles: i.roles, roleKey: i.roleKey, agent: i.agent as Address, owner: entry.owner }, result.block);
      for (const r of sim.records) expect(r.blockHash.toLowerCase(), `${c.id} ${r.controlId}: same block as the configuration`).toBe(result.block.hash.toLowerCase());
      out.execution = {
        method: "Read-only eth_call from the agent address through the Roles module, every control at the block the configuration was read at. Simulated from the agent address; not signed by the agent's key.",
        stateChecked: sim.stateChecked,
        records: sim.records,
      };
    }
    write(c.id, out);
  }

  if (!only || only === REVOCATION.id) await revocationCase();
  if (!only || only === DRIFT.id) await driftCase();

  async function revocationCase() {
  // #13: one fixture, before and after the owner's revocation (spec 13, F1). Recorded last: the
  // revocation is mined on this anvil and moves its block on.
  const entry = registry.find((r) => r.name === REVOCATION.fixture)!;
  const f = { ...fx[REVOCATION.fixture]!, roleKey: entry.roleKey };
  const { after, revocation } = await recordRevocation(inject("rpcUrl"), rpc, f, registry);
  expect(after.result).toBe("permission mismatch");
  expect(after.reasons.map((x) => x.code)).toContain("agent-not-member");
  const out: RecordedInspection = {
    kind: "recorded-local-fork",
    ...REVOCATION,
    registered: true,
    commit,
    inspectorSourceModified: dirty,
    upstreamForkBlock: String(L.pinnedBlock),
    recordedAt: new Date().toISOString(),
    identities: { safe: entry.safe, roles: entry.roles, roleKey: entry.roleKey, agent: entry.agent, owner: entry.owner },
    result: after,
    revocation,
  };
  write(REVOCATION.id, out);
  }

  // #15: one fixture, before and after the owner's allowance raise (spec 15, A1). Recorded after the
  // revocation case: it mines a transaction and moves the block on.
  async function driftCase() {
    const entry = registry.find((r) => r.name === DRIFT.fixture)!;
    const f = { ...fx[DRIFT.fixture]!, roleKey: entry.roleKey };
    const { after, drift } = await recordDrift(inject("rpcUrl"), rpc, f, registry);
    expect(after.result).toBe("permission mismatch");
    expect(after.reasons.map((x) => x.code)).toContain("allowance-above-budget");
    const out: RecordedInspection = {
      kind: "recorded-local-fork",
      ...DRIFT,
      registered: true,
      commit,
      inspectorSourceModified: dirty,
      upstreamForkBlock: String(L.pinnedBlock),
      recordedAt: new Date().toISOString(),
      identities: { safe: entry.safe, roles: entry.roles, roleKey: entry.roleKey, agent: entry.agent, owner: entry.owner },
      result: after,
      drift,
    };
    write(DRIFT.id, out);
  }
});
