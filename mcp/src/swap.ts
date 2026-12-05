// The demonstration agent's swap calldata, built by the preset's own Solidity builder
// (script/SimRecords.s.sol buildSwap(), NamedControls.swap): no copy of the calldata layout here.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Address, Hex } from "viem";
import { type Fixture, forge } from "../../app/record/execution.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
let n = 0;

export function buildSwap(url: string, f: Fixture, amountWei: bigint, minOut?: bigint): { to: Address; value: "0"; data: Hex; operation: 0 } {
  const dir = `${ROOT}sim-out/mcp-swap-${process.pid}-${++n}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/fixture.json`, JSON.stringify(f));
  forge(["--sig", "buildSwap()", "--rpc-url", url, "--no-storage-caching"], { BURSAR_SIM_DIR: dir, BURSAR_SWAP_AMOUNT: amountWei.toString(), ...(minOut === undefined ? {} : { BURSAR_SWAP_MIN_OUT: minOut.toString() }) });
  const s = JSON.parse(readFileSync(`${dir}/swap.json`, "utf8")) as { to: Address; data: Hex };
  return { to: s.to, value: "0", data: s.data, operation: 0 };
}
