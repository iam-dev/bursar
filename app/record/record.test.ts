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
import type { RecordedExecution } from "../src/execution.js";
import type { RecordedInspection } from "../src/recorded.js";
import { simulateControls } from "./execution.js";

// `controls`: #12 (spec 12, F2): the six named controls are simulated in this same run, at the block
// the inspector read, and written next to the configuration result.
const CASES: { id: string; fixture: string; title: string; registered: boolean; expected: string; controls?: true }[] = [
  { id: "demo", fixture: "demo", title: "Demo Safe as configured", registered: true, expected: "matches preset", controls: true },
  { id: "after-swap", fixture: "after-swap", title: "Demo Safe after one 0.01 WETH swap by the agent", registered: true, expected: "matches preset", controls: true },
  { id: "above-budget", fixture: "allowance-above-budget", title: "Modified: allowance above the budget", registered: true, expected: "permission mismatch" },
  { id: "periodic", fixture: "periodic-refill", title: "Modified: periodic refill (unsupported)", registered: true, expected: "unknown" },
  { id: "unregistered", fixture: "demo", title: "A Safe outside the supported demonstration", registered: false, expected: "unknown" },
];

it("records the demonstration results from the local fork", async () => {
  const rpc = httpRpc(inject("rpcUrl"));
  const registry = await buildRegistry(rpc);
  const fx = readFixtures();
  const commit = execSync("git rev-parse HEAD").toString().trim();
  const dirty = execSync("git status --porcelain -- ../inspector ../script ../src").toString().trim() !== "";
  for (const c of CASES) {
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
    writeFileSync(new URL(`../src/recorded/${c.id}.json`, import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
    if (!c.controls) continue;
    if (!result.block || !result.inspected.roleKey || !result.inspected.roles || !result.inspected.agent) throw new Error(`${c.id}: no role or block to simulate at`);
    const i = result.inspected;
    const sim = await simulateControls(inject("rpcUrl"), c.id, { safe: i.safe, roles: i.roles!, roleKey: i.roleKey!, agent: i.agent! as `0x${string}` }, result.block);
    for (const r of sim.records) expect(r.blockHash.toLowerCase(), `${c.id} ${r.controlId}: same block as the configuration`).toBe(result.block.hash.toLowerCase());
    const execution: RecordedExecution = {
      kind: "recorded-local-fork",
      id: c.id,
      commit,
      sourceModified: dirty,
      upstreamForkBlock: String(L.pinnedBlock),
      recordedAt: out.recordedAt,
      method: "Read-only eth_call from the agent address through the Roles module, every control at the block the configuration was read at. Simulated from the agent address; not signed by the agent's key.",
      stateChecked: sim.stateChecked,
      records: sim.records,
    };
    writeFileSync(new URL(`../src/recorded/${c.id}.execution.json`, import.meta.url), `${JSON.stringify(execution, null, 2)}\n`);
  }
});
