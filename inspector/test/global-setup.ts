// Starts a LOCAL anvil fork of Base at the pinned block on 127.0.0.1, confirms it is anvil forked
// at that block, deploys the fixtures with script/InspectorFixtures.s.sol (anvil's unlocked
// development accounts; no private key), and hands the loopback URL to the tests. BASE_RPC_URL
// (upstream) is given to anvil only. Nothing is broadcast anywhere else.
// BURSAR_INSPECTOR_DEV_RPC=<loopback url> reuses an anvil that already has the fixtures (development only).
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getAddress, keccak256, toBytes } from "viem";
import type { TestProject } from "vitest/node";
import { L } from "../src/literals.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PIN = L.pinnedBlock;
const DEV_OWNER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
let anvil: ChildProcess | undefined;

async function rpc(url: string, method: string, params: unknown[] = []) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = (await r.json()) as { result?: unknown; error?: { message: string } };
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
}

export default async function setup(project: TestProject) {
  const dev = process.env.BURSAR_INSPECTOR_DEV_RPC;
  if (dev) {
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(dev)) throw new Error("BURSAR_INSPECTOR_DEV_RPC must be a loopback URL");
    project.provide("rpcUrl", dev);
    return;
  }
  const upstream = process.env.BASE_RPC_URL;
  if (!upstream) throw new Error("BASE_RPC_URL (upstream Base RPC, given to anvil only) is not set");
  const port = 18545 + Math.floor(Math.random() * 1000);
  const url = `http://127.0.0.1:${port}`;
  anvil = spawn("anvil", ["--host", "127.0.0.1", "--port", String(port), "--fork-url", upstream, "--fork-block-number", String(PIN), "--silent"], { stdio: "ignore" });
  anvil.unref();
  for (let i = 0; ; i++) {
    try {
      await rpc(url, "eth_chainId");
      break;
    } catch {
      if (i > 120) throw new Error("anvil did not start");
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const info = (await rpc(url, "anvil_nodeInfo")) as { forkConfig?: { forkBlockNumber?: number } };
  if (info?.forkConfig?.forkBlockNumber !== PIN) throw new Error(`the node on ${url} is not anvil forked at ${PIN}`);
  // Unlock the two code-free fixture addresses on this local anvil only (see the script).
  for (const label of ["bursar.inspector.agent", "bursar.inspector.other"]) {
    const a = getAddress(`0x${keccak256(toBytes(label)).slice(-40)}`);
    await rpc(url, "anvil_impersonateAccount", [a]);
    await rpc(url, "anvil_setBalance", [a, "0x56bc75e2d63100000"]);
  }
  if (!existsSync(`${ROOT}inspector/.fixtures`)) mkdirSync(`${ROOT}inspector/.fixtures`);
  const forge = spawnSync(
    "forge",
    ["script", "script/InspectorFixtures.s.sol", "--tc", "InspectorFixtures", "--rpc-url", url, "--broadcast", "--unlocked", "--sender", DEV_OWNER, "--legacy", "--with-gas-price", "1000000000", "--silent"],
    { cwd: ROOT, env: { ...process.env, BURSAR_LOCAL_ANVIL: "true", BASE_RPC_URL: "" }, stdio: ["ignore", "ignore", "pipe"], timeout: 600_000 },
  );
  if (forge.status !== 0) throw new Error(`fixture deployment failed: ${forge.stderr?.toString().slice(-2000)}`);
  project.provide("rpcUrl", url);
  return () => {
    anvil?.kill("SIGKILL");
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    rpcUrl: string;
  }
}
