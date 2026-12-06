// F5: the existing local-fork checks, reused. A fork is accepted only when the URL from the
// environment is loopback (the inspector launcher's own pattern), the node is anvil forked at the
// pinned Base block, and it reports Base's chain ID. Chain ID alone is never taken as a local fork.
// The URL is never taken from a tool argument.
import { L } from "../../inspector/src/literals.js";
import type { Registration } from "../../inspector/src/registry.js";
import { type Eip1193, httpRpc, quantity, rpcRequest } from "../../inspector/src/rpc.js";
import { buildRegistry } from "../../inspector/test/fixtures.js";

export const LOOPBACK = /^http:\/\/127\.0\.0\.1:\d+$/;

export interface Fork {
  url: string;
  rpc: Eip1193;
  registry: Registration[];
}

export async function checkFork(url: string): Promise<{ ok: true; fork: Fork } | { ok: false; reason: string }> {
  if (!LOOPBACK.test(url)) return { ok: false, reason: "the configured fork RPC is not a loopback URL (http://127.0.0.1:<port>)" };
  const rpc = httpRpc(url, 60_000);
  try {
    const info = (await rpcRequest(rpc, "anvil_nodeInfo", [])) as { forkConfig?: { forkBlockNumber?: number } } | null;
    if (info?.forkConfig?.forkBlockNumber !== L.pinnedBlock) return { ok: false, reason: `the configured node is not anvil forked at the pinned Base block ${L.pinnedBlock}` };
    const chain = Number(quantity(await rpcRequest(rpc, "eth_chainId", []), "chain ID"));
    if (chain !== L.chainId) return { ok: false, reason: `the configured node reports chain ${chain}, not Base (${L.chainId})` };
    return { ok: true, fork: { url, rpc, registry: await buildRegistry(rpc) } };
  } catch (e) {
    return { ok: false, reason: `the configured fork could not be confirmed: ${(e as Error).message.slice(0, 160)}` };
  }
}
