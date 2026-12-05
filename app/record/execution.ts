// #12.3 Execution evidence in the same recording run as the configuration results (spec 12, F2, F3).
// For one fixture it: confirms the node is still at the inspected block; builds the six named
// controls with script/SimRecords.s.sol buildNamed() (the preset's Solidity builder); simulates each
// by eth_call from the agent address through the Roles module at the inspected block hash; checks
// that balances, allowances, nonces and the block are unchanged; and classifies the responses with
// the existing classify() step. Loopback anvil only; nothing is broadcast; no key is used.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Address, type Hex, encodeFunctionData, parseAbi } from "viem";
import { permit2ReadAbi, rolesReadAbi, tokenReadAbi } from "../../inspector/src/abi.js";
import { L } from "../../inspector/src/literals.js";
import { type Eip1193, getBlock, quantity, rpcRequest } from "../../inspector/src/rpc.js";
import type { FixtureEntry } from "../../inspector/test/fixtures.js";
import type { ControlRecord } from "../src/execution.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HEX = /^0x([0-9a-fA-F]{2})*$/;
const nonceAbi = parseAbi(["function nonce() view returns (uint256)"]);

interface Normalised {
  kind: "result" | "revert" | "infra";
  data: string;
  cause: string;
  observedChainId: number;
}

/**
 * The JSON-RPC envelope checks of script/simulate.sh normalise(), for one raw eth_call reply. The
 * raw reply is needed (a revert's data is in the error object), so this one request bypasses the
 * inspector's client.
 */
export function normalise(body: unknown, observedChainId: number): Normalised {
  const infra = (cause: string): Normalised => ({ kind: "infra", data: "", cause, observedChainId });
  if (typeof body !== "object" || body === null || (body as { jsonrpc?: unknown }).jsonrpc !== "2.0") return infra("malformed RPC response");
  const b = body as { id?: unknown; result?: unknown; error?: { code?: unknown; message?: unknown; data?: unknown } };
  if (b.id !== 1) return infra("malformed RPC response: response id does not match the request");
  if (("result" in b) === ("error" in b)) return infra("malformed RPC response: must contain exactly one of result and error");
  if ("result" in b) return typeof b.result === "string" && HEX.test(b.result) ? { kind: "result", data: b.result.toLowerCase(), cause: "", observedChainId } : infra("malformed RPC response: result is not hex data");
  if (typeof b.error !== "object" || b.error === null) return infra("malformed RPC response: error is not an object");
  if (b.error.code === 3) {
    const d = b.error.data ?? "0x";
    return typeof d === "string" && HEX.test(d) ? { kind: "revert", data: d.toLowerCase(), cause: "", observedChainId } : infra("malformed RPC response: revert data is not hex data");
  }
  return infra(`RPC error ${String(b.error.code ?? "?")}: ${String(b.error.message ?? "").slice(0, 120)}`);
}

async function rawCall(url: string, params: unknown[]): Promise<unknown> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params }) });
  return r.json();
}

export function forge(args: string[], env: Record<string, string>) {
  const p = spawnSync("forge", ["script", "script/SimRecords.s.sol", "--tc", "SimRecords", ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env, BASE_RPC_URL: "" },
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 600_000,
  });
  if (p.status !== 0) throw new Error(`forge ${args.join(" ")} failed: ${(p.stderr?.toString() + p.stdout?.toString()).slice(-2000)}`);
}

export interface Fixture extends FixtureEntry {
  roleKey: Hex;
}

/** Everything a read-only call must leave alone (simulate.sh state()), as [label, value] pairs. */
export async function state(rpc: Eip1193, f: Fixture): Promise<[string, string][]> {
  const C = L.contracts;
  const call = (to: Address, data: Hex) => rpcRequest(rpc, "eth_call", [{ to, data }, "latest"]);
  const balance = (token: Address, owner: Address) => call(token, encodeFunctionData({ abi: tokenReadAbi, functionName: "balanceOf", args: [owner] }));
  const reads: [string, Promise<unknown>][] = [
    ["block", getBlock(rpc, "latest").then((b) => `${b.number} ${b.hash}`)],
    ["safe WETH", balance(C.weth.address, f.safe)],
    ["safe USDC", balance(C.usdc.address, f.safe)],
    ["agent WETH", balance(C.weth.address, f.agent)],
    ["agent USDC", balance(C.usdc.address, f.agent)],
    ["roles allowance", call(f.roles, encodeFunctionData({ abi: rolesReadAbi, functionName: "allowances", args: [L.preset.allowanceKey] }))],
    ["permit2 allowance", call(C.permit2.address, encodeFunctionData({ abi: permit2ReadAbi, functionName: "allowance", args: [f.safe, C.weth.address, C.universalRouter.address] }))],
    ["erc20 allowance to Permit2", call(C.weth.address, encodeFunctionData({ abi: tokenReadAbi, functionName: "allowance", args: [f.safe, C.permit2.address] }))],
    ["safe nonce", call(f.safe, encodeFunctionData({ abi: nonceAbi, functionName: "nonce" }))],
    ["agent nonce", rpcRequest(rpc, "eth_getTransactionCount", [f.agent, "latest"])],
    ["owner nonce", rpcRequest(rpc, "eth_getTransactionCount", [f.owner, "latest"])],
  ];
  const values = await Promise.all(reads.map(([, v]) => v));
  return reads.map(([label], i) => [label, String(values[i])]);
}

export interface Simulation {
  records: ControlRecord[];
  stateChecked: string[];
  /** The block timestamp the controls were built at (their deadline is one hour later). */
  buildTimestamp: number;
}

/** `build`: the SimRecords step that writes the calls (#12: the six named controls; #13: the revoked swap). */
export async function simulateControls(
  url: string,
  rpc: Eip1193,
  id: string,
  f: Fixture,
  block: { number: string | bigint; hash: Hex },
  build: { sig: string; env?: Record<string, string> } = { sig: "buildNamed()" },
): Promise<Simulation> {
  const dir = `${ROOT}sim-out/execution-${id}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(`${dir}/responses`, { recursive: true });
  const latest = await getBlock(rpc, "latest");
  if (latest.number !== BigInt(block.number) || latest.hash.toLowerCase() !== block.hash.toLowerCase()) throw new Error(`the node is not at the inspected block ${block.number} ${block.hash}`);
  writeFileSync(`${dir}/fixture.json`, JSON.stringify(f));

  forge(["--sig", build.sig, "--rpc-url", url, "--no-storage-caching"], { ...build.env, BURSAR_SIM_DIR: dir });
  const built = JSON.parse(readFileSync(`${dir}/build.json`, "utf8")) as { blockNumber: number; timestamp: number };
  if (BigInt(built.blockNumber) !== latest.number) throw new Error(`controls were built at block ${built.blockNumber}, not ${latest.number}`);
  const calls = JSON.parse(readFileSync(`${dir}/calls.json`, "utf8")) as { controlId: string; rolesCalldata: Hex }[];

  const before = await state(rpc, f);
  const chain = Number(quantity(await rpcRequest(rpc, "eth_chainId", []), "chain ID"));
  // The calls are independent and pinned to one block hash; the responses are written once all have answered.
  const responses = await Promise.all(
    calls.map(async (c) =>
      chain !== L.chainId
        ? { kind: "infra", data: "", cause: `wrong chain ID: node reports ${chain}`, observedChainId: chain }
        : normalise(await rawCall(url, [{ from: f.agent, to: f.roles, data: c.rolesCalldata }, { blockHash: block.hash }]), chain),
    ),
  );
  calls.forEach((c, i) => writeFileSync(`${dir}/responses/${c.controlId}.json`, JSON.stringify(responses[i])));
  const after = await state(rpc, f);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`state changed during read-only simulation:\n${JSON.stringify(before)}\n---\n${JSON.stringify(after)}`);

  writeFileSync(
    `${dir}/context.json`,
    JSON.stringify({ source: "local-fork", chainId: L.chainId, forkBlock: L.pinnedBlock, simulationBlock: Number(latest.number), blockHash: latest.hash, controlCount: calls.length }),
  );
  forge(["--sig", "classify()"], { BURSAR_SIM_DIR: dir, BURSAR_RECORDS_OUT: `${dir}/records.json` });
  return { records: JSON.parse(readFileSync(`${dir}/records.json`, "utf8")) as ControlRecord[], stateChecked: before.map(([label]) => label), buildTimestamp: built.timestamp };
}
