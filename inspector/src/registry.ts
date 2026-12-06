// Registered demonstrations (spec decision 2). Only a registered Safe can match the preset; any
// other address is "unknown (outside the supported demonstration)", even if its configuration
// looks identical. Expected identities come from here and from literals.json, never from the
// inspected state.
import { type Address, type Hex, getAddress, isAddress } from "viem";

export type EvidenceSource = "local-fork" | "public-chain";

export interface Registration {
  name: string;
  source: EvidenceSource;
  safe: Address;
  roles: Address;
  /** Block in which the Roles module was created (history starts here, spec F1). */
  rolesCreationBlock: bigint;
  owner: Address;
  agent: Address;
  roleKey: Hex;
  allowanceKey: Hex;
}

/**
 * Public-chain demonstrations. The Base mainnet demo Safe of #9, from the deployment record
 * deployments/base-mainnet.json (manifest 0x4e588621…b010; read-back at block 66,822,252, verified
 * independently with `script/deploy-base.sh --verify`). The Roles module was created in block
 * 66,821,910 (transaction 2 of the record).
 */
export const PUBLIC_REGISTRY: readonly Registration[] = [
  {
    name: "Bursar demo Safe on Base mainnet (#9)",
    source: "public-chain",
    safe: "0xB6591f7bE87E41336793377d466f93D58f118db6",
    roles: "0x13068210Fd608720C0134B4Ff25880Ed75456343",
    rolesCreationBlock: 66_821_910n,
    owner: "0x9a464B25A4E90803cAFf7182984587B9a0Cea726",
    agent: "0x4ffd9c5a5397fcC4E6eD7Fd1d1B01B3fd21227D4",
    // keccak256("bursar.spike4.agent") and keccak256("bursar.spike4.WETH"), as in the manifest's preset.
    roleKey: "0x00d7c28159fd9d908e1fc5dad5fa4839d2ac49e63dae89e3de6705cbfd680c3b",
    allowanceKey: "0x552632486cdfaf4df7bbc5266cd8a4d040a153a197fd6badd1e1e7bab7e63cc5",
  },
];

export function findRegistration(registry: readonly Registration[], safe: Address): Registration | undefined {
  return registry.find((r) => r.safe.toLowerCase() === safe.toLowerCase());
}

/** Parses a test-only registry file (local-fork fixtures). Rejects anything but local-fork entries. */
export function parseLocalRegistry(json: unknown): Registration[] {
  if (!Array.isArray(json)) throw new Error("registry: expected an array");
  return json.map((e: Record<string, unknown>, i) => {
    const addr = (k: string): Address => {
      const v = e[k];
      if (typeof v !== "string" || !isAddress(v)) throw new Error(`registry[${i}].${k}: not an address`);
      return getAddress(v);
    };
    const hex = (k: string): Hex => {
      const v = e[k];
      if (typeof v !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(v)) throw new Error(`registry[${i}].${k}: not bytes32`);
      return v.toLowerCase() as Hex;
    };
    if (e.source !== "local-fork") throw new Error(`registry[${i}]: a file registry may only hold local-fork entries`);
    const block = e.rolesCreationBlock;
    if (typeof block !== "string" && typeof block !== "number") throw new Error(`registry[${i}].rolesCreationBlock missing`);
    return {
      name: String(e.name ?? `entry ${i}`),
      source: "local-fork",
      safe: addr("safe"),
      roles: addr("roles"),
      rolesCreationBlock: BigInt(block),
      owner: addr("owner"),
      agent: addr("agent"),
      roleKey: hex("roleKey"),
      allowanceKey: hex("allowanceKey"),
    };
  });
}
