#!/usr/bin/env node
// bursar-inspect: prints a plain summary of the configuration result and writes the JSON.
//   node inspector/dist/cli.js --rpc <url> --safe <address> [--block <n>] [--out result.json]
//        [--secondary-rpc <url>] [--registry <file>]   (--registry: local-fork fixtures only)
// Reads only. It sends no transaction and needs no key.
import { readFileSync, writeFileSync } from "node:fs";
import { type Address, getAddress, isAddress } from "viem";
import { inspect } from "./inspect.js";
import { httpRpc } from "./rpc.js";
import { PUBLIC_REGISTRY, type Registration, parseLocalRegistry } from "./registry.js";
import type { InspectionResult } from "./types.js";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const rpc = (url: string) => httpRpc(url);

export function summary(r: InspectionResult): string {
  const lines = [
    `Configuration match: ${r.result.toUpperCase()}`,
    `  evidence: configuration only, source ${r.source ?? "none"}; execution tests ${r.executionEvidence}; overall verification ${r.overallVerification}`,
    `  block: ${r.block ? `${r.block.number} (${r.block.hash}, timestamp ${r.block.timestamp})` : "not read"}`,
    `  Safe ${r.inspected.safe}, Roles ${r.inspected.roles ?? "-"}, role ${r.inspected.roleKey ?? "-"}, agent ${r.inspected.agent ?? "-"}`,
    "",
    "Checks:",
    ...r.checks.map((c) => `  [${c.status.padEnd(7)}] ${c.label}${c.detail ? ` - ${c.detail}` : ""}`),
  ];
  if (r.reasons.length) lines.push("", "Reasons:", ...r.reasons.map((x) => `  (${x.severity}) ${x.code}: ${x.message}`));
  if (r.warnings.length) lines.push("", "Warnings:", ...r.warnings.map((w) => `  ${w.message}`));
  const o = r.operationalState;
  lines.push(
    "",
    "Operational state (may change within the supported bounds):",
    `  allowance: stored balance ${o.storedAllowance?.balanceWei ?? "-"} wei (refill ${o.storedAllowance?.refillWei ?? "-"}, period ${o.storedAllowance?.period ?? "-"}, timestamp ${o.storedAllowance?.timestamp ?? "-"}); effective ${o.effectiveAllowanceWei ?? "unknown"}`,
    `  WETH approval to Permit2 ${o.erc20ApprovalWei ?? "-"}; Permit2 to router ${o.permit2ApprovalWei ?? "-"} (expires ${o.permit2Expiration ?? "-"}${o.permit2Expired ? ", EXPIRED" : ""})`,
    `  Safe WETH ${o.safeWethWei ?? "-"} wei, USDC ${o.safeUsdcUnits ?? "-"} units`,
  );
  if (r.otherRoles.length) lines.push("", "Outside the verified scope (other roles):", ...r.otherRoles.map((x) => `  ${x.roleKey}: members ${x.members.join(", ") || "none"}`));
  lines.push(
    "",
    "Not covered:",
    ...r.scopeOfClaim.excluded.map((x) => `  - ${x}`),
    "Assumptions:",
    ...r.scopeOfClaim.assumptions.map((x) => `  - ${x}`),
    "Limitations:",
    ...r.scopeOfClaim.limitations.map((x) => `  - ${x}`),
  );
  return lines.join("\n");
}

async function main() {
  const url = arg("rpc");
  const safe = arg("safe");
  if (!url || !safe || !isAddress(safe)) {
    console.error("usage: bursar-inspect --rpc <url> --safe <address> [--block <n>] [--out <file>] [--secondary-rpc <url>] [--registry <file>]");
    process.exit(2);
  }
  let registry: readonly Registration[] = PUBLIC_REGISTRY;
  const file = arg("registry");
  if (file) registry = [...PUBLIC_REGISTRY, ...parseLocalRegistry(JSON.parse(readFileSync(file, "utf8")))];
  const second = arg("secondary-rpc");
  const block = arg("block");
  const result = await inspect({
    rpc: rpc(url),
    secondaryRpc: second ? rpc(second) : undefined,
    safe: getAddress(safe) as Address,
    block: block ? BigInt(block) : undefined,
    registry,
  });
  console.log(summary(result));
  const out = arg("out") ?? "inspection.json";
  writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`\nJSON written to ${out}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
