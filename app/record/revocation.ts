// #13.3 The revocation transition on one fixture (spec 13, F1 to F5): BEFORE inspection and the six
// named controls at block N; the owner's revocation (RevokeMembership via SimRecords.buildRevocation)
// sent by the unlocked fixture owner on the loopback anvil and checked itself (F3); AFTER inspection
// and the byte-identical swap at block M; what must stay is compared (F4). Loopback anvil only.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Address, type Hex, decodeEventLog, encodeAbiParameters, encodeFunctionData, hexToBigInt, keccak256, parseAbi, toEventSelector } from "viem";
import { inspect } from "../../inspector/src/inspect.js";
import { rolesEventsAbi } from "../../inspector/src/abi.js";
import { L } from "../../inspector/src/literals.js";
import type { Registration } from "../../inspector/src/registry.js";
import { type Eip1193, rpcRequest } from "../../inspector/src/rpc.js";
import type { InspectionResult } from "../../inspector/src/types.js";
import type { RecordedRevocation } from "../src/revocation.js";
import { type Fixture, forge, simulateControls, state } from "./execution.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const METHOD = "Read-only eth_call from the agent address through the Roles module, at the block the configuration was read at. Simulated from the agent address; not signed by the agent's key.";
export const EXECUTION_SUCCESS = toEventSelector("ExecutionSuccess(bytes32,uint256)");
export const EXECUTION_FAILURE = toEventSelector("ExecutionFailure(bytes32,uint256)");
const moduleAbi = parseAbi(["function isModuleEnabled(address module) view returns (bool)"]);
/** Reads that a transaction necessarily changes; everything else read by state() must be equal. */
const MOVES = new Set(["block", "safe nonce", "owner nonce"]);
/** Inspector checks about what the preset configured; status and detail must be equal before and after. */
const KEPT_CHECKS = ["roles-wiring", "agent", "grants", "allowance", "approvals", "other-roles"];

/** Roles storage: roles mapping at L.roles.rolesMappingSlot, Role.members at its offset. */
export function memberSlot(roleKey: Hex, agent: Address): Hex {
  const base = hexToBigInt(keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [roleKey, BigInt(L.roles.rolesMappingSlot)])));
  return keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [agent, base + BigInt(L.roles.roleStructOffsets.members)]));
}

export const block = (r: InspectionResult) => {
  if (!r.block) throw new Error("no block read");
  return r.block;
};

export async function recordRevocation(url: string, rpc: Eip1193, f: Fixture, registry: Registration[]): Promise<{ after: InspectionResult; revocation: RecordedRevocation }> {
  const slot = memberSlot(f.roleKey, f.agent);
  const word = () => rpcRequest(rpc, "eth_getStorageAt", [f.roles, slot, "latest"]) as Promise<Hex>;

  // BEFORE (block N): the #12 path, unchanged.
  const before = await inspect({ rpc, safe: f.safe, registry });
  if (before.result !== "matches preset") throw new Error(`revocation BEFORE: ${before.result}`);
  const sim = await simulateControls(url, rpc, "revocation-before", f, block(before));
  const swapBefore = sim.records.find((r) => r.controlId === "authorized-swap");
  if (swapBefore?.outcome !== "authorized action succeeded") throw new Error("revocation BEFORE: the authorized swap did not succeed");
  const stateBefore = await state(rpc, f);
  const wordBefore = await word();

  // The owner's revocation, built by the one encoder, mined on the loopback anvil.
  const dir = `${ROOT}sim-out/revocation-tx`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/fixture.json`, JSON.stringify(f));
  forge(["--sig", "buildRevocation()"], { BURSAR_SIM_DIR: dir });
  const tx = JSON.parse(readFileSync(`${dir}/revocation.json`, "utf8")) as { to: Address; data: Hex };
  if (tx.to.toLowerCase() !== f.safe.toLowerCase()) throw new Error("revocation is not addressed to the fixture's Safe");
  const hash = (await rpcRequest(rpc, "eth_sendTransaction", [{ from: f.owner, to: tx.to, data: tx.data }])) as Hex;
  const receipt = (await rpcRequest(rpc, "eth_getTransactionReceipt", [hash])) as {
    status: Hex;
    blockNumber: Hex;
    blockHash: Hex;
    from: Address;
    to: Address;
    logs: { address: Address; topics: Hex[]; data: Hex }[];
  } | null;
  // F3: not the outer receipt alone.
  if (!receipt || receipt.status !== "0x1") throw new Error("revocation transaction failed or was not mined");
  const fromSafe = receipt.logs.filter((l) => l.address.toLowerCase() === f.safe.toLowerCase());
  if (!fromSafe.some((l) => l.topics[0] === EXECUTION_SUCCESS) || fromSafe.some((l) => l.topics[0] === EXECUTION_FAILURE)) throw new Error("the Safe did not report ExecutionSuccess");
  const assigned = receipt.logs
    .filter((l) => l.address.toLowerCase() === f.roles.toLowerCase())
    .map((l) => {
      try {
        return decodeEventLog({ abi: rolesEventsAbi, topics: l.topics as [Hex, ...Hex[]], data: l.data });
      } catch {
        return null;
      }
    })
    .filter((e) => e?.eventName === "AssignRoles");
  if (assigned.length !== 1) throw new Error(`expected one AssignRoles event, found ${assigned.length}`);
  const a = assigned[0]!.args as { module: Address; roleKeys: readonly Hex[]; memberOf: readonly boolean[] };
  if (a.module.toLowerCase() !== f.agent.toLowerCase() || a.roleKeys.length !== 1 || a.roleKeys[0]!.toLowerCase() !== f.roleKey.toLowerCase() || a.memberOf[0] !== false)
    throw new Error("AssignRoles does not remove the agent from the role");
  const wordAfter = await word();
  if (hexToBigInt(wordBefore) !== 1n || hexToBigInt(wordAfter) !== 0n) throw new Error(`membership word ${wordBefore} -> ${wordAfter}`);
  const enabled = (await rpcRequest(rpc, "eth_call", [{ to: f.roles, data: encodeFunctionData({ abi: moduleAbi, functionName: "isModuleEnabled", args: [f.agent] }) }, "latest"])) as Hex;

  // AFTER (block M): a new inspection and the byte-identical swap.
  const after = await inspect({ rpc, safe: f.safe, registry });
  if (BigInt(block(after).number) <= BigInt(block(before).number)) throw new Error("AFTER is not a later block");
  const afterSim = await simulateControls(url, rpc, "revocation-after", f, block(after), { sig: "buildRevoked()", env: { BURSAR_SIM_DEADLINE: String(sim.buildTimestamp + 3600) } });
  const revoked = afterSim.records[0];
  if (afterSim.records.length !== 1 || revoked?.controlId !== "revoked-swap") throw new Error("expected one revoked-swap record");
  if (revoked.calldata.toLowerCase() !== swapBefore.calldata.toLowerCase()) throw new Error("the revoked swap is not byte-identical to the authorized swap");

  // F4: what must stay.
  const stateAfter = await state(rpc, f);
  const reads = stateBefore.filter(([label]) => !MOVES.has(label));
  for (const [label, v] of reads) {
    const w = stateAfter.find(([l]) => l === label)?.[1];
    if (w !== v) throw new Error(`F4: ${label} changed: ${v} -> ${w}`);
  }
  for (const id of KEPT_CHECKS) {
    const b = before.checks.find((c) => c.id === id);
    const c = after.checks.find((x) => x.id === id);
    if (!b || !c || b.status !== c.status || b.detail !== c.detail) throw new Error(`F4: inspector check ${id} differs before and after`);
  }

  return {
    after,
    revocation: {
      before: { result: before, execution: { method: METHOD, stateChecked: sim.stateChecked, records: sim.records } },
      transaction: {
        network: "local-fork",
        hash,
        blockNumber: String(hexToBigInt(receipt.blockNumber)),
        blockHash: receipt.blockHash,
        from: receipt.from,
        to: receipt.to,
        safeExecution: "ExecutionSuccess",
        assignRoles: { module: a.module, roleKeys: [...a.roleKeys], memberOf: [...a.memberOf] },
        membershipWord: { before: wordBefore, after: wordAfter },
        agentModuleEnabledAfter: hexToBigInt(enabled) === 1n,
      },
      unchanged: { reads, checks: KEPT_CHECKS },
      after: { method: METHOD, stateChecked: afterSim.stateChecked, records: afterSim.records },
    },
  };
}
