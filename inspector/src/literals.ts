// Expected values. Every value here is checked on the pinned Base fork by
// test/InspectorLiterals.t.sol; none is taken from the inspected state.
import raw from "./literals.json" with { type: "json" };
import type { Address, Hex } from "viem";

interface ContractLiteral {
  address: Address;
  codeHash: Hex;
}

export interface Literals {
  literalsVersion: number;
  chainId: number;
  pinnedBlock: number;
  contracts: Record<
    | "safeL2Singleton"
    | "safeProxyFactory"
    | "safeFallbackHandler"
    | "rolesMastercopy"
    | "moduleProxyFactory"
    | "universalRouter"
    | "permit2"
    | "weth"
    | "usdc"
    | "usdcImplementation"
    | "poolWethUsdc500"
    | "v3Factory",
    ContractLiteral
  >;
  usdcImplementationSlot: Hex;
  safe: {
    version: string;
    proxyRuntimeCodeHash: Hex;
    singletonSlot: Hex;
    guardSlot: Hex;
    fallbackHandlerSlot: Hex;
    threshold: number;
  };
  roles: {
    version: string;
    proxyRuntimeCodeHash: Hex;
    rolesMappingSlot: number;
    roleStructOffsets: { members: number; targets: number; scopeConfig: number };
    scopeHeaderWithoutPointer: Hex;
    scopeHeaderPointerMask: Hex;
  };
  preset: {
    roleKey: Hex;
    allowanceKey: Hex;
    target: Address;
    selector: Hex;
    executionOptions: number;
    targetClearance: number;
    budgetWei: string;
    conditionCount: number;
    conditionsHash: Hex;
    packedConditions: Hex;
    packedConditionsCodeHash: Hex;
  };
  events: Record<string, { signature: string; topic: Hex }>;
}

export const L = raw as unknown as Literals;
