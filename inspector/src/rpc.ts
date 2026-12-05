// Block-pinned reads (spec "One block", F7). Every state read names the block by hash
// (EIP-1898 `{ blockHash }`); a provider that refuses that form, errors or answers in an
// unexpected shape raises EvidenceError, which the inspector turns into "unknown". There is no
// fallback to `latest`.
import {
  type Abi,
  type Address,
  type ContractFunctionArgs,
  type ContractFunctionName,
  type DecodeFunctionResultReturnType,
  type Hex,
  decodeFunctionResult,
  encodeFunctionData,
  http,
  keccak256,
} from "viem";

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

/** A plain JSON-RPC client over HTTP: no retries, no batching, no fallback. */
export function httpRpc(url: string, timeoutMs = 30_000): Eip1193 {
  const t = http(url, { retryCount: 0, timeout: timeoutMs })({});
  return { request: (a) => t.request(a as never) };
}

export class EvidenceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly evidence?: unknown,
  ) {
    super(message);
  }
}

export interface PinnedBlock {
  number: bigint;
  hash: Hex;
  timestamp: bigint;
}

const WORD = /^0x[0-9a-fA-F]{64}$/; // a complete 32-byte word; shorter answers are malformed, never padded
const BYTES = /^0x([0-9a-fA-F]{2})*$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const QUANTITY = /^0x(0|[1-9a-fA-F][0-9a-fA-F]*)$/;

function describe(e: unknown): string {
  if (e instanceof Error) return e.message.split("\n")[0] ?? e.name;
  return String(e);
}

export async function rpcRequest(rpc: Eip1193, method: string, params: unknown[]): Promise<unknown> {
  try {
    return await rpc.request({ method, params });
  } catch (e) {
    throw new EvidenceError("rpc-error", `${method} failed: ${describe(e)}`);
  }
}

export function quantity(v: unknown, what: string): bigint {
  if (typeof v !== "string" || !QUANTITY.test(v)) throw new EvidenceError("malformed-response", `${what} is not a quantity`, v);
  return BigInt(v);
}

export function hash32(v: unknown, what: string): Hex {
  if (typeof v !== "string" || !HASH.test(v)) throw new EvidenceError("malformed-response", `${what} is not a 32-byte hash`, v);
  return v.toLowerCase() as Hex;
}

export function bytes(v: unknown, what: string): Hex {
  if (typeof v !== "string" || !BYTES.test(v)) throw new EvidenceError("malformed-response", `${what} is not hex bytes`, v);
  return v.toLowerCase() as Hex;
}

/** A block by number or tag, with its hash, number and timestamp validated. */
export async function getBlock(rpc: Eip1193, block: bigint | "latest"): Promise<PinnedBlock> {
  const tag = block === "latest" ? "latest" : `0x${block.toString(16)}`;
  const b = (await rpcRequest(rpc, "eth_getBlockByNumber", [tag, false])) as Record<string, unknown> | null;
  if (b === null || typeof b !== "object") throw new EvidenceError("block-unavailable", `block ${tag} is not available`);
  const number = quantity(b.number, "block number");
  if (block !== "latest" && number !== block) throw new EvidenceError("malformed-response", `asked for block ${block}, got ${number}`);
  return { number, hash: hash32(b.hash, "block hash"), timestamp: quantity(b.timestamp, "block timestamp") };
}

export class PinnedReader {
  constructor(
    readonly rpc: Eip1193,
    readonly block: PinnedBlock,
  ) {}

  private at(hash: Hex = this.block.hash) {
    return { blockHash: hash };
  }

  async storage(address: Address, slot: Hex): Promise<Hex> {
    const r = await rpcRequest(this.rpc, "eth_getStorageAt", [address, slot, this.at()]);
    if (typeof r !== "string" || !WORD.test(r)) throw new EvidenceError("malformed-response", `storage ${address} ${slot} is not a word`, r);
    return r.toLowerCase() as Hex;
  }

  async code(address: Address, blockHash?: Hex): Promise<Hex> {
    const r = await rpcRequest(this.rpc, "eth_getCode", [address, this.at(blockHash)]);
    return bytes(r, `code of ${address}`);
  }

  async codeHash(address: Address): Promise<Hex | null> {
    const c = await this.code(address);
    return c === "0x" ? null : keccak256(c);
  }

  async balance(address: Address): Promise<bigint> {
    return quantity(await rpcRequest(this.rpc, "eth_getBalance", [address, this.at()]), `balance of ${address}`);
  }

  async rawCall(to: Address, data: Hex): Promise<Hex> {
    const r = await rpcRequest(this.rpc, "eth_call", [{ to, data }, this.at()]);
    return bytes(r, `call to ${to}`);
  }

  async read<
    const abi extends Abi,
    name extends ContractFunctionName<abi, "view" | "pure">,
    const args extends ContractFunctionArgs<abi, "view" | "pure", name>,
  >(
    address: Address,
    abi: abi,
    functionName: name,
    args: args,
  ): Promise<DecodeFunctionResultReturnType<abi, name, args>> {
    const data = encodeFunctionData({ abi, functionName, args } as never);
    const out = await this.rawCall(address, data);
    try {
      return decodeFunctionResult({ abi, functionName, args, data: out } as never) as DecodeFunctionResultReturnType<
        abi,
        name,
        args
      >;
    } catch (e) {
      throw new EvidenceError("malformed-response", `${String(functionName)} on ${address}: ${describe(e)}`, out);
    }
  }
}
