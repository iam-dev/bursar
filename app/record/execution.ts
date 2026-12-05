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
import { L } from "../../inspector/src/literals.js";
import type { ControlRecord } from "../src/execution.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HEX = /^0x([0-9a-fA-F]{2})*$/;
const DEV_OWNER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

interface Normalised {
  kind: "result" | "revert" | "infra";
  data: string;
  cause: string;
  observedChainId: number;
}

async function post(url: string, method: string, params: unknown[]): Promise<unknown> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return r.json();
}

async function result(url: string, method: string, params: unknown[]): Promise<unknown> {
  const j = (await post(url, method, params)) as { result?: unknown; error?: { message: string } };
  if (j.error || j.result === undefined) throw new Error(`${method}: ${j.error?.message ?? "no result"}`);
  return j.result;
}

/** The JSON-RPC envelope checks of script/simulate.sh normalise(), for one eth_call reply. */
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

function forge(args: string[], env: Record<string, string>) {
  const p = spawnSync("forge", ["script", "script/SimRecords.s.sol", "--tc", "SimRecords", ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env, BASE_RPC_URL: "" },
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 600_000,
  });
  if (p.status !== 0) throw new Error(`forge ${args.join(" ")} failed: ${(p.stderr?.toString() + p.stdout?.toString()).slice(-2000)}`);
}

const ERC20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)"]);
const SAFE_ABI = parseAbi(["function nonce() view returns (uint256)"]);
const ROLES_ABI = parseAbi(["function allowances(bytes32) view returns (uint128,uint128,uint64,uint128,uint64)"]);
const PERMIT2_ABI = parseAbi(["function allowance(address,address,address) view returns (uint160,uint48,uint48)"]);

/** Everything a read-only call must leave alone (simulate.sh state()). */
async function state(url: string, f: Fixture): Promise<string[]> {
  const C = L.contracts;
  const call = async (label: string, to: Address, data: Hex) => `${label} ${String(await result(url, "eth_call", [{ to, data }, "latest"]))}`;
  const block = (await result(url, "eth_getBlockByNumber", ["latest", false])) as { number: string; hash: string };
  return [
    `block ${block.number} ${block.hash}`,
    await call("safe WETH", C.weth.address as Address, encodeFunctionData({ abi: ERC20, functionName: "balanceOf", args: [f.safe] })),
    await call("safe USDC", C.usdc.address as Address, encodeFunctionData({ abi: ERC20, functionName: "balanceOf", args: [f.safe] })),
    await call("agent USDC", C.usdc.address as Address, encodeFunctionData({ abi: ERC20, functionName: "balanceOf", args: [f.agent] })),
    await call("agent WETH", C.weth.address as Address, encodeFunctionData({ abi: ERC20, functionName: "balanceOf", args: [f.agent] })),
    await call("roles allowance", f.roles, encodeFunctionData({ abi: ROLES_ABI, functionName: "allowances", args: [L.preset.allowanceKey as Hex] })),
    await call("permit2 allowance", C.permit2.address as Address, encodeFunctionData({ abi: PERMIT2_ABI, functionName: "allowance", args: [f.safe, C.weth.address as Address, C.universalRouter.address as Address] })),
    await call("erc20 allowance to Permit2", C.weth.address as Address, encodeFunctionData({ abi: ERC20, functionName: "allowance", args: [f.safe, C.permit2.address as Address] })),
    await call("safe nonce", f.safe, encodeFunctionData({ abi: SAFE_ABI, functionName: "nonce" })),
    `agent nonce ${String(await result(url, "eth_getTransactionCount", [f.agent, "latest"]))}`,
    `owner nonce ${String(await result(url, "eth_getTransactionCount", [DEV_OWNER, "latest"]))}`,
  ];
}

export interface Fixture {
  safe: Address;
  roles: Address;
  roleKey: Hex;
  agent: Address;
}

export interface Simulation {
  records: ControlRecord[];
  stateChecked: string[];
}

export async function simulateControls(url: string, id: string, f: Fixture, block: { number: string | bigint; hash: Hex }): Promise<Simulation> {
  const dir = `${ROOT}sim-out/execution-${id}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(`${dir}/responses`, { recursive: true });
  const latest = (await result(url, "eth_getBlockByNumber", ["latest", false])) as { number: string; hash: string };
  if (BigInt(latest.number) !== BigInt(block.number) || latest.hash.toLowerCase() !== block.hash.toLowerCase())
    throw new Error(`the node is not at the inspected block ${block.number} ${block.hash}`);
  writeFileSync(`${dir}/fixture.json`, JSON.stringify(f));

  forge(["--sig", "buildNamed()", "--rpc-url", url, "--no-storage-caching"], { BURSAR_SIM_DIR: dir });
  const build = JSON.parse(readFileSync(`${dir}/build.json`, "utf8")) as { blockNumber: number };
  if (BigInt(build.blockNumber) !== BigInt(block.number)) throw new Error(`controls were built at block ${build.blockNumber}, not ${block.number}`);
  const calls = JSON.parse(readFileSync(`${dir}/calls.json`, "utf8")) as { controlId: string; rolesCalldata: Hex; value: number; operation: number }[];

  const before = await state(url, f);
  const chain = Number(BigInt((await result(url, "eth_chainId", [])) as string));
  for (const c of calls) {
    const n =
      chain !== L.chainId
        ? { kind: "infra", data: "", cause: `wrong chain ID: node reports ${chain}`, observedChainId: chain }
        : normalise(await post(url, "eth_call", [{ from: f.agent, to: f.roles, data: c.rolesCalldata }, { blockHash: block.hash }]), chain);
    writeFileSync(`${dir}/responses/${c.controlId}.json`, JSON.stringify(n));
  }
  const after = await state(url, f);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`state changed during read-only simulation:\n${before.join("\n")}\n---\n${after.join("\n")}`);

  writeFileSync(
    `${dir}/context.json`,
    JSON.stringify({ source: "local-fork", chainId: L.chainId, forkBlock: L.pinnedBlock, simulationBlock: Number(block.number), blockHash: block.hash, controlCount: calls.length }),
  );
  forge(["--sig", "classify()"], { BURSAR_SIM_DIR: dir, BURSAR_RECORDS_OUT: `${dir}/records.json` });
  const raw = JSON.parse(readFileSync(`${dir}/records.json`, "utf8")) as Omit<ControlRecord, "value" | "operation">[];
  const records = raw.map((r, i) => {
    const c = calls[i]!;
    if (c.controlId !== r.controlId) throw new Error("records are not in call order");
    return { ...r, value: String(c.value), operation: c.operation === 0 ? "call" : "delegatecall" } as ControlRecord;
  });
  return { records, stateChecked: before.map((s) => s.split(" 0x")[0]!.replace(/ \d.*$/, "")) };
}
