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
 * Public-chain demonstrations. Empty while #9 (the Base deployment) is deferred: the mainnet demo
 * Safe is added here once it is deployed and its read-back is recorded.
 */
export const PUBLIC_REGISTRY: readonly Registration[] = [];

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
