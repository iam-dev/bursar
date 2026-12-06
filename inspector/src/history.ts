// Event history of the Roles module and its replay (spec F1 and F2). The replay follows the
// pinned Roles v2.1.1 source: see docs/specs/10-inspector.md, "Replay semantics".
import { type Address, type Hex, decodeEventLog, getAddress } from "viem";
import { rolesEventsAbi } from "./abi.js";
import { L } from "./literals.js";
import { type Eip1193, EvidenceError, type PinnedReader, bytes, getBlock, hash32, quantity, rpcRequestRateLimited, sleep, type Wait } from "./rpc.js";

export interface RawLog {
  blockNumber: bigint;
  blockHash: Hex;
  logIndex: bigint;
  transactionHash: Hex;
  topics: Hex[];
  data: Hex;
}

export interface Condition {
  parent: number;
  paramType: number;
  operator: number;
  compValue: Hex;
}

export type Clearance = 0 | 1 | 2; // None, Target, Function
export interface TargetState {
  clearance: Clearance;
  options: number;
}
export type ScopeState = { kind: "wildcard"; options: number } | { kind: "conditions"; options: number; conditions: Condition[] };

export interface RoleState {
  members: Map<Address, boolean>;
  targets: Map<Address, TargetState>;
  /** key: scopeKey(target, selector) */
  scopes: Map<Hex, ScopeState & { target: Address; selector: Hex }>;
}

export interface AllowanceState {
  balance: bigint;
  maxRefill: bigint;
  refill: bigint;
  period: bigint;
  timestamp: bigint;
}

export interface ReplayedState {
  owner: Address | null;
  avatar: Address | null;
  target: Address | null;
  roles: Map<Hex, RoleState>;
  allowances: Map<Hex, AllowanceState>;
  defaultRoles: Map<Address, Hex>;
  unwrappers: Map<Hex, Address>;
  modules: Set<Address>;
}

const ZERO32 = `0x${"0".repeat(64)}` as Hex;

export function scopeKey(target: Address, selector: Hex): Hex {
  return `0x${target.slice(2).toLowerCase()}${selector.slice(2).toLowerCase()}${"0".repeat(16)}` as Hex;
}

/**
 * Contiguous log ranges over [from, to], each answered or the whole fetch fails (F1). The default
 * range is 1,000 blocks: base-rpc.publicnode.com and base.gateway.tenderly.co answer 1,000-block
 * eth_getLogs ranges but publicnode refuses 2,000 (checked 6 Dec 2026, #9.7).
 */
export async function fetchLogs(
  rpc: Eip1193,
  address: Address,
  from: bigint,
  to: bigint,
  pinnedHash: Hex,
  chunk = 1000n,
  wait: Wait = sleep,
): Promise<RawLog[]> {
  const all: RawLog[] = [];
  for (let start = from; start <= to; start += chunk) {
    const end = start + chunk - 1n < to ? start + chunk - 1n : to;
    // A public provider may refuse a burst of these from a browser with HTTP 429 (#9.8): the same
    // range is asked again after a short wait; the answer then passes every check below.
    const r = await rpcRequestRateLimited(rpc, "eth_getLogs", [
      { address, fromBlock: `0x${start.toString(16)}`, toBlock: `0x${end.toString(16)}` },
    ], wait);
    if (!Array.isArray(r)) throw new EvidenceError("malformed-response", `eth_getLogs [${start}, ${end}] did not return a list`, r);
    for (const raw of r as Record<string, unknown>[]) {
      if (typeof raw !== "object" || raw === null) throw new EvidenceError("malformed-response", "log is not an object");
      if (typeof raw.address !== "string" || raw.address.toLowerCase() !== address.toLowerCase())
        throw new EvidenceError("history-inconsistent", `log from another emitter ${String(raw.address)}`);
      if (raw.removed === true) throw new EvidenceError("history-inconsistent", "log marked removed");
      const log: RawLog = {
        blockNumber: quantity(raw.blockNumber, "log blockNumber"),
        blockHash: hash32(raw.blockHash, "log blockHash"),
        logIndex: quantity(raw.logIndex, "log logIndex"),
        transactionHash: hash32(raw.transactionHash, "log transactionHash"),
        topics: Array.isArray(raw.topics) ? raw.topics.map((t, i) => hash32(t, `log topic ${i}`)) : [],
        data: bytes(raw.data, "log data"),
      };
      if (log.topics.length === 0) throw new EvidenceError("history-inconsistent", "anonymous log from the Roles module");
      if (log.blockNumber < start || log.blockNumber > end)
        throw new EvidenceError("history-inconsistent", `log at block ${log.blockNumber} outside the requested range [${start}, ${end}]`);
      if (log.blockNumber === to && log.blockHash !== pinnedHash.toLowerCase())
        throw new EvidenceError("history-inconsistent", `log at the inspected block carries another block hash`);
      all.push(log);
    }
  }
  all.sort((a, b) => (a.blockNumber === b.blockNumber ? Number(a.logIndex - b.logIndex) : a.blockNumber < b.blockNumber ? -1 : 1));
  for (let i = 1; i < all.length; i++) {
    const p = all[i - 1]!;
    const c = all[i]!;
    if (p.blockNumber === c.blockNumber && p.logIndex === c.logIndex)
      throw new EvidenceError("history-inconsistent", `duplicate log identity (${c.blockNumber}, ${c.logIndex})`);
    if (p.blockNumber === c.blockNumber && p.blockHash !== c.blockHash)
      throw new EvidenceError("history-inconsistent", `two block hashes for block ${c.blockNumber}`);
  }
  return all;
}

/** Same history from two providers (required for public-chain evidence, F1). */
export function sameHistory(a: RawLog[], b: RawLog[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((x, i) => {
    const y = b[i]!;
    return (
      x.blockNumber === y.blockNumber &&
      x.blockHash === y.blockHash &&
      x.logIndex === y.logIndex &&
      x.transactionHash === y.transactionHash &&
      x.data === y.data &&
      x.topics.join() === y.topics.join()
    );
  });
}

/**
 * Creation check (F1): no code at the module address in the block before the registered creation
 * block, code in it, and the module's first three logs are its setup events in one transaction
 * at that block, naming the registered Safe.
 */
export async function checkCreation(rpc: Eip1193, reader: PinnedReader, roles: Address, creation: bigint, safe: Address, logs: RawLog[]): Promise<void> {
  if (creation < 1n || creation > reader.block.number)
    throw new EvidenceError("creation-block-invalid", `creation block ${creation} is not before the inspected block`);
  const before = await getBlock(rpc, creation - 1n);
  const at = await getBlock(rpc, creation);
  if ((await reader.code(roles, before.hash)) !== "0x")
    throw new EvidenceError("history-not-from-creation", `the Roles module already has code at block ${creation - 1n}`);
  if ((await reader.code(roles, at.hash)) === "0x")
    throw new EvidenceError("history-not-from-creation", `the Roles module has no code at the registered creation block ${creation}`);
  const t = L.events;
  const first = logs.slice(0, 3);
  const expected = [t.OwnershipTransferred!.topic, t.RolesModSetup!.topic, t.Initialized!.topic];
  if (
    first.length !== 3 ||
    first.some((l, i) => l.topics[0] !== expected[i]!.toLowerCase() || l.blockNumber !== creation || l.transactionHash !== first[0]!.transactionHash)
  )
    throw new EvidenceError("history-not-from-creation", "the module's first logs are not its setup events at the creation block");
  const setup = decodeEventLog({ abi: rolesEventsAbi, data: first[1]!.data, topics: first[1]!.topics as [Hex, ...Hex[]] });
  if (setup.eventName !== "RolesModSetup") throw new EvidenceError("history-not-from-creation", "setup event not decoded");
  const a = setup.args;
  if (getAddress(a.owner) !== getAddress(safe) || getAddress(a.avatar) !== getAddress(safe) || getAddress(a.target) !== getAddress(safe))
    throw new EvidenceError("history-not-from-creation", "the setup event does not name the registered Safe as owner, avatar and target");
}

function role(s: ReplayedState, key: Hex): RoleState {
  let r = s.roles.get(key);
  if (!r) {
    r = { members: new Map(), targets: new Map(), scopes: new Map() };
    s.roles.set(key, r);
  }
  return r;
}

/** Replays decoded events into effective state. Any topic outside the pinned table is unknown. */
export function replay(logs: RawLog[]): ReplayedState {
  const s: ReplayedState = {
    owner: null,
    avatar: null,
    target: null,
    roles: new Map(),
    allowances: new Map(),
    defaultRoles: new Map(),
    unwrappers: new Map(),
    modules: new Set(),
  };
  const known = new Set(Object.values(L.events).map((e) => e.topic.toLowerCase()));
  for (const log of logs) {
    if (!known.has(log.topics[0]!)) throw new EvidenceError("unknown-event", `event topic ${log.topics[0]} is not in the pinned Roles source`, log);
    let ev;
    try {
      ev = decodeEventLog({ abi: rolesEventsAbi, data: log.data, topics: log.topics as [Hex, ...Hex[]], strict: true });
    } catch {
      throw new EvidenceError("malformed-event", `event at (${log.blockNumber}, ${log.logIndex}) does not decode`, log);
    }
    const k = (h: Hex) => h.toLowerCase() as Hex;
    switch (ev.eventName) {
      case "AllowTarget":
        role(s, k(ev.args.roleKey)).targets.set(getAddress(ev.args.targetAddress), { clearance: 1, options: ev.args.options });
        break;
      case "ScopeTarget":
        role(s, k(ev.args.roleKey)).targets.set(getAddress(ev.args.targetAddress), { clearance: 2, options: 0 });
        break;
      case "RevokeTarget":
        // Function scopes are NOT cleared (PermissionBuilder.revokeTarget).
        role(s, k(ev.args.roleKey)).targets.set(getAddress(ev.args.targetAddress), { clearance: 0, options: 0 });
        break;
      case "AllowFunction": {
        const t = getAddress(ev.args.targetAddress);
        role(s, k(ev.args.roleKey)).scopes.set(scopeKey(t, ev.args.selector), { kind: "wildcard", options: ev.args.options, target: t, selector: k(ev.args.selector) });
        break;
      }
      case "ScopeFunction": {
        const t = getAddress(ev.args.targetAddress);
        role(s, k(ev.args.roleKey)).scopes.set(scopeKey(t, ev.args.selector), {
          kind: "conditions",
          options: ev.args.options,
          conditions: ev.args.conditions.map((c) => ({ parent: c.parent, paramType: c.paramType, operator: c.operator, compValue: k(c.compValue) })),
          target: t,
          selector: k(ev.args.selector),
        });
        break;
      }
      case "RevokeFunction":
        role(s, k(ev.args.roleKey)).scopes.delete(scopeKey(getAddress(ev.args.targetAddress), ev.args.selector));
        break;
      case "AssignRoles": {
        const m = getAddress(ev.args.module);
        if (ev.args.roleKeys.length !== ev.args.memberOf.length) throw new EvidenceError("malformed-event", "AssignRoles arrays differ in length", log);
        ev.args.roleKeys.forEach((rk, i) => role(s, k(rk)).members.set(m, ev.args.memberOf[i]!));
        break;
      }
      case "SetDefaultRole":
        s.defaultRoles.set(getAddress(ev.args.module), k(ev.args.defaultRoleKey));
        break;
      case "EnabledModule":
        s.modules.add(getAddress(ev.args.module));
        break;
      case "DisabledModule":
        s.modules.delete(getAddress(ev.args.module));
        break;
      case "SetAllowance":
        s.allowances.set(k(ev.args.allowanceKey), {
          balance: ev.args.balance,
          maxRefill: ev.args.maxRefill,
          refill: ev.args.refill,
          period: ev.args.period,
          timestamp: ev.args.timestamp,
        });
        break;
      case "ConsumeAllowance": {
        const a = s.allowances.get(k(ev.args.allowanceKey));
        if (!a) throw new EvidenceError("history-inconsistent", "allowance consumed before it was set", log);
        a.balance = ev.args.newBalance;
        break;
      }
      case "SetUnwrapAdapter":
        s.unwrappers.set(scopeKey(getAddress(ev.args.to), ev.args.selector), getAddress(ev.args.adapter));
        break;
      case "OwnershipTransferred":
        s.owner = getAddress(ev.args.newOwner);
        break;
      case "AvatarSet":
        s.avatar = getAddress(ev.args.newAvatar);
        break;
      case "TargetSet":
        s.target = getAddress(ev.args.newTarget);
        break;
      case "RolesModSetup":
        s.avatar = getAddress(ev.args.avatar);
        s.target = getAddress(ev.args.target);
        break;
      case "Initialized":
      case "HashExecuted":
      case "HashInvalidated":
        break; // no effect on any grant
    }
  }
  return s;
}

export const NO_ROLE = ZERO32;
