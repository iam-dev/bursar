// The canonical action identity (spec 33, F1), shared by the server and the agent.
import { type Address, type Hex, encodeAbiParameters, keccak256 } from "viem";

export interface Action {
  to: Address;
  value: bigint;
  operation: number;
  data: Hex;
}

/** keccak256(abi.encode(address to, uint256 value, uint8 operation, bytes data)): canonical ABI encoding. */
export function actionHash(a: Action): Hex {
  return keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "uint8" }, { type: "bytes" }], [a.to, a.value, a.operation, a.data]));
}
