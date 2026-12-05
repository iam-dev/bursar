// Test-only registry of the local-fork fixtures (spec decision 2): each variant is registered, so
// its result comes from its modification, not from being unregistered. The creation block of each
// Roles module is found from the node's code history (binary search on eth_getCode by block),
// which is harness setup, not inspected evidence.
import { readFileSync } from "node:fs";
import { type Address, type Hex, getAddress } from "viem";
import { L } from "../src/literals.js";
import type { Registration } from "../src/registry.js";
import { type Eip1193, getBlock } from "../src/rpc.js";

export interface FixtureEntry {
  safe: Address;
  roles: Address;
  owner: Address;
  agent: Address;
}

export const FIXTURES_FILE = new URL("../.fixtures/fixtures.json", import.meta.url);

export function readFixtures(): Record<string, FixtureEntry> {
  return JSON.parse(readFileSync(FIXTURES_FILE, "utf8"));
}

async function hasCode(rpc: Eip1193, a: Address, n: bigint): Promise<boolean> {
  const c = (await rpc.request({ method: "eth_getCode", params: [a, `0x${n.toString(16)}`] })) as Hex;
  return c !== "0x";
}

export async function creationBlock(rpc: Eip1193, a: Address): Promise<bigint> {
  let lo = BigInt(L.pinnedBlock);
  let hi = (await getBlock(rpc, "latest")).number;
  if (!(await hasCode(rpc, a, hi))) throw new Error(`${a} has no code`);
  while (lo < hi) {
    const mid = (lo + hi) / 2n;
    if (await hasCode(rpc, a, mid)) hi = mid;
    else lo = mid + 1n;
  }
  return lo;
}

export async function buildRegistry(rpc: Eip1193, names?: string[]): Promise<Registration[]> {
  const fx = readFixtures();
  const out: Registration[] = [];
  for (const [name, e] of Object.entries(fx)) {
    if (names && !names.includes(name)) continue;
    out.push({
      name,
      source: "local-fork",
      safe: getAddress(e.safe),
      roles: getAddress(e.roles),
      rolesCreationBlock: await creationBlock(rpc, getAddress(e.roles)),
      owner: getAddress(e.owner),
      agent: getAddress(e.agent),
      roleKey: L.preset.roleKey,
      allowanceKey: L.preset.allowanceKey,
    });
  }
  return out;
}
