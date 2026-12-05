// #15.3 The permission-drift transition on one fixture (spec 15, A1 to A5, F1 to F3): BEFORE
// inspection and the six named controls at block N; the owner's allowance raise (RaiseAllowance via
// SimRecords.buildDrift) sent by the unlocked fixture owner on the loopback anvil and checked itself;
// AFTER inspection at block M: permission mismatch (allowance-above-budget), never unknown; what
// must stay is compared (F1). No controls after the change (D4). Loopback anvil only.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Address, type Hex, decodeEventLog, encodeFunctionData, hexToBigInt } from "viem";
import { rolesEventsAbi, rolesReadAbi } from "../../inspector/src/abi.js";
import { inspect } from "../../inspector/src/inspect.js";
import { L } from "../../inspector/src/literals.js";
import type { Registration } from "../../inspector/src/registry.js";
import { type Eip1193, rpcRequest } from "../../inspector/src/rpc.js";
import type { InspectionResult } from "../../inspector/src/types.js";
import type { RecordedDrift } from "../src/drift.js";
import { type Fixture, forge, simulateControls, state } from "./execution.js";
import { EXECUTION_FAILURE, EXECUTION_SUCCESS, METHOD, block, memberSlot } from "./revocation.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const RAISED_WEI = 100_000_000_000_000_000n; // 0.10 WETH
/** F1: reads that the transaction necessarily or legitimately changes; everything else read by state() must be equal. */
const MOVES = new Set(["block", "safe nonce", "owner nonce", "roles allowance"]);
/** Inspector checks about the permission policy other than the allowance; status and detail must be equal. */
const KEPT_CHECKS = ["roles-wiring", "agent", "grants", "approvals", "other-roles"];

export async function recordDrift(url: string, rpc: Eip1193, f: Fixture, registry: Registration[]): Promise<{ after: InspectionResult; drift: RecordedDrift }> {
  const key = L.preset.allowanceKey as Hex;
  const budget = BigInt(L.preset.budgetWei);
  const allowance = async () => {
    const data = (await rpcRequest(rpc, "eth_call", [{ to: f.roles, data: encodeFunctionData({ abi: rolesReadAbi, functionName: "allowances", args: [key] }) }, "latest"])) as Hex;
    return { raw: data, balance: hexToBigInt(`0x${data.slice(2 + 64 * 3, 2 + 64 * 4)}`) };
  };
  const member = () => rpcRequest(rpc, "eth_getStorageAt", [f.roles, memberSlot(f.roleKey, f.agent), "latest"]) as Promise<Hex>;

  // BEFORE (block N): the #12 path, unchanged.
  const before = await inspect({ rpc, safe: f.safe, registry });
  if (before.result !== "matches preset") throw new Error(`drift BEFORE: ${before.result}`);
  const sim = await simulateControls(url, rpc, "drift-before", f, block(before));
  for (const r of sim.records) if (r.blockHash.toLowerCase() !== block(before).hash.toLowerCase()) throw new Error(`drift BEFORE ${r.controlId}: not at the configuration's block`);
  const stateBefore = await state(rpc, f);
  const allowanceBefore = await allowance();
  if (allowanceBefore.balance !== budget) throw new Error(`drift BEFORE: allowance ${allowanceBefore.balance}, expected the budget ${budget}`);
  const memberBefore = await member();

  // The owner's allowance raise, built by the one encoder, mined on the loopback anvil.
  const dir = `${ROOT}sim-out/drift-tx`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/fixture.json`, JSON.stringify(f));
  forge(["--sig", "buildDrift()"], { BURSAR_SIM_DIR: dir });
  const tx = JSON.parse(readFileSync(`${dir}/drift.json`, "utf8")) as { to: Address; data: Hex };
  if (tx.to.toLowerCase() !== f.safe.toLowerCase()) throw new Error("the drift transaction is not addressed to the fixture's Safe");
  const hash = (await rpcRequest(rpc, "eth_sendTransaction", [{ from: f.owner, to: tx.to, data: tx.data }])) as Hex;
  const receipt = (await rpcRequest(rpc, "eth_getTransactionReceipt", [hash])) as {
    status: Hex;
    blockNumber: Hex;
    blockHash: Hex;
    from: Address;
    to: Address;
    logs: { address: Address; topics: Hex[]; data: Hex }[];
  } | null;
  // A2: not the outer receipt alone.
  if (!receipt || receipt.status !== "0x1") throw new Error("drift transaction failed or was not mined");
  if (receipt.from.toLowerCase() !== f.owner.toLowerCase() || receipt.to.toLowerCase() !== f.safe.toLowerCase()) throw new Error("drift transaction: unexpected from or to");
  const fromSafe = receipt.logs.filter((l) => l.address.toLowerCase() === f.safe.toLowerCase());
  if (!fromSafe.some((l) => l.topics[0] === EXECUTION_SUCCESS) || fromSafe.some((l) => l.topics[0] === EXECUTION_FAILURE)) throw new Error("the Safe did not report ExecutionSuccess");
  const set = receipt.logs
    .filter((l) => l.address.toLowerCase() === f.roles.toLowerCase())
    .map((l) => {
      try {
        return decodeEventLog({ abi: rolesEventsAbi, topics: l.topics as [Hex, ...Hex[]], data: l.data });
      } catch {
        return null;
      }
    })
    .filter((e) => e?.eventName === "SetAllowance");
  if (set.length !== 1) throw new Error(`expected one SetAllowance event, found ${set.length}`);
  const e = set[0]!.args as { allowanceKey: Hex; balance: bigint; maxRefill: bigint; refill: bigint; period: bigint };
  if (e.allowanceKey.toLowerCase() !== key.toLowerCase() || e.balance !== RAISED_WEI || e.refill !== 0n || e.period !== 0n) throw new Error("SetAllowance does not raise the preset key to 0.10 WETH, one-off");
  const allowanceAfter = await allowance();
  if (allowanceAfter.balance !== RAISED_WEI) throw new Error(`allowance read back ${allowanceAfter.balance}`);
  if ((await member()) !== memberBefore) throw new Error("F1: membership word changed");

  // AFTER (block M): a new inspection; mismatch, not unknown (A3).
  const after = await inspect({ rpc, safe: f.safe, registry });
  if (BigInt(block(after).number) <= BigInt(block(before).number)) throw new Error("AFTER is not a later block");
  if (BigInt(block(after).number) < hexToBigInt(receipt.blockNumber)) throw new Error("AFTER was read before the drift transaction was mined");
  if (after.result !== "permission mismatch") throw new Error(`drift AFTER: ${after.result}`);
  if (!after.reasons.some((r) => r.code === "allowance-above-budget")) throw new Error("drift AFTER: allowance-above-budget not reported");

  // F1: the allowance is the only permission-policy change.
  const stateAfter = await state(rpc, f);
  const reads = stateBefore.filter(([label]) => !MOVES.has(label));
  for (const [label, v] of reads) {
    const w = stateAfter.find(([l]) => l === label)?.[1];
    if (w !== v) throw new Error(`F1: ${label} changed: ${v} -> ${w}`);
  }
  for (const id of KEPT_CHECKS) {
    const b = before.checks.find((c) => c.id === id);
    const c = after.checks.find((x) => x.id === id);
    if (!b || !c || b.status !== c.status || b.detail !== c.detail) throw new Error(`F1: inspector check ${id} differs before and after`);
  }
  const read = (label: string) => hexToBigInt(stateAfter.find(([l]) => l === label)![1] as Hex);
  const permit2 = hexToBigInt(`0x${(stateAfter.find(([l]) => l === "permit2 allowance")![1] as Hex).slice(2, 66)}`);
  const constraints = { safeWeth: String(read("safe WETH")), erc20Approval: String(read("erc20 allowance to Permit2")), permit2Approval: String(permit2) };
  // F3: the owner-held constraints still limit input to the budget.
  if (BigInt(constraints.erc20Approval) !== budget || BigInt(constraints.permit2Approval) !== budget || BigInt(constraints.safeWeth) > budget)
    throw new Error(`F3: funding or approvals are not at most the budget: ${JSON.stringify(constraints)}`);

  return {
    after,
    drift: {
      before: { result: before, execution: { method: METHOD, stateChecked: sim.stateChecked, records: sim.records } },
      transaction: {
        network: "local-fork",
        hash,
        blockNumber: String(hexToBigInt(receipt.blockNumber)),
        blockHash: receipt.blockHash,
        from: receipt.from,
        to: receipt.to,
        safeExecution: "ExecutionSuccess",
        setAllowance: { allowanceKey: e.allowanceKey, balance: String(e.balance), maxRefill: String(e.maxRefill), refill: String(e.refill), period: String(e.period) },
        allowanceBalance: { before: String(allowanceBefore.balance), after: String(allowanceAfter.balance) },
      },
      unchanged: { reads, checks: KEPT_CHECKS },
      constraints,
    },
  };
}
