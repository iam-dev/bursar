// The agent's view of the local fork (spec 33, F4, F5). Created only after the existing
// local-fork checks pass (loopback URL, anvil forked at the pinned Base block, Base chain ID) and
// only for a registered fixture; the agent's code-free development address is impersonated on that
// anvil only. No key, no public chain. Its one transaction is the exact action Bursar answered for,
// sent through Roles with shouldRevert = true, and judged by its effects, not by the receipt alone.
import { type Address, type Hex, decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { L } from "../../../inspector/src/literals.js";
import { type Eip1193, rpcRequest } from "../../../inspector/src/rpc.js";
import type { Fixture } from "../../../app/record/execution.js";
import { checkFork } from "../fork.js";
import { buildSwap } from "../swap.js";
import type { ActionInput, Chain, ExecutionReport } from "./decide.js";

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const roles = parseAbi([
  "function execTransactionWithRole(address to, uint256 value, bytes data, uint8 operation, bytes32 roleKey, bool shouldRevert) returns (bool)",
  "function allowances(bytes32) view returns (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 timestamp)",
]);

export async function forkChain(url: string, f: Fixture): Promise<{ chain: Chain; rpc: Eip1193 }> {
  const c = await checkFork(url);
  if (!c.ok) throw new Error(`not a confirmed local fork: ${c.reason}`);
  const reg = c.fork.registry.find((r) => r.safe.toLowerCase() === f.safe.toLowerCase());
  if (!reg || reg.agent.toLowerCase() !== f.agent.toLowerCase() || reg.roles.toLowerCase() !== f.roles.toLowerCase() || reg.roleKey !== f.roleKey)
    throw new Error("not a registered fixture on this fork");
  const rpc = c.fork.rpc;
  await rpcRequest(rpc, "anvil_impersonateAccount", [f.agent]);

  const call = async (to: Address, data: Hex) => (await rpcRequest(rpc, "eth_call", [{ to, data }, "latest"])) as Hex;
  const balance = async (token: Address) => BigInt(await call(token, encodeFunctionData({ abi: erc20, functionName: "balanceOf", args: [f.safe] })));
  const allowance = async () =>
    decodeFunctionResult({ abi: roles, functionName: "allowances", data: await call(f.roles, encodeFunctionData({ abi: roles, functionName: "allowances", args: [L.preset.allowanceKey] })) })[3];

  const chain: Chain = {
    safeUsdc: () => balance(L.contracts.usdc.address),
    currentBlock: async () => {
      const b = (await rpcRequest(rpc, "eth_getBlockByNumber", ["latest", false])) as { number: Hex; hash: Hex };
      return { number: BigInt(b.number).toString(), hash: b.hash };
    },
    buildSwap: async (amount) => buildSwap(url, f, amount) as ActionInput,
    execute: async (a: ActionInput, amountIn: bigint, expected): Promise<ExecutionReport> => {
      const before = { weth: await balance(L.contracts.weth.address), usdc: await balance(L.contracts.usdc.address), allowance: await allowance() };
      // Review F2: recheck the simulated block immediately before sending, after the reads.
      const now = await chain.currentBlock();
      if (now.number !== expected.number || now.hash.toLowerCase() !== expected.hash.toLowerCase())
        return { ok: false, txHash: null, blockNumber: null, checks: [{ check: "fork still at the simulated block", held: false, detail: `${expected.number} ${expected.hash} -> ${now.number} ${now.hash}` }] };
      const data = encodeFunctionData({ abi: roles, functionName: "execTransactionWithRole", args: [a.to, 0n, a.data, 0, f.roleKey, true] });
      let txHash: Hex | null = null;
      type Receipt = { status: Hex; blockNumber: Hex; from: Address; to: Address } | null;
      let receipt: Receipt = null as Receipt;
      try {
        txHash = (await rpcRequest(rpc, "eth_sendTransaction", [{ from: f.agent, to: f.roles, data, gas: "0x2dc6c0" }])) as Hex;
        for (let i = 0; i < 40 && !receipt; i++) {
          receipt = (await rpcRequest(rpc, "eth_getTransactionReceipt", [txHash])) as Receipt;
          if (!receipt) await new Promise((r) => setTimeout(r, 250));
        }
      } catch (e) {
        return { ok: false, txHash, blockNumber: null, checks: [{ check: "transaction mined", held: false, detail: (e as Error).message.slice(0, 200) }] };
      }
      const after = { weth: await balance(L.contracts.weth.address), usdc: await balance(L.contracts.usdc.address), allowance: await allowance() };
      const checks = [
        { check: "receipt status success", held: receipt?.status === "0x1", detail: String(receipt?.status) },
        { check: "sent from the agent to the Roles module", held: receipt?.from.toLowerCase() === f.agent.toLowerCase() && receipt?.to.toLowerCase() === f.roles.toLowerCase(), detail: `${receipt?.from} -> ${receipt?.to}` },
        { check: "Safe WETH down by the input", held: before.weth - after.weth === amountIn, detail: `${before.weth} -> ${after.weth}` },
        { check: "Safe USDC increased", held: after.usdc > before.usdc, detail: `${before.usdc} -> ${after.usdc}` },
        { check: "role allowance consumed by the input", held: before.allowance - after.allowance === amountIn, detail: `${before.allowance} -> ${after.allowance}` },
      ];
      return { ok: checks.every((c) => c.held), txHash, blockNumber: receipt ? BigInt(receipt.blockNumber).toString() : null, checks };
    },
  };
  return { chain, rpc };
}
