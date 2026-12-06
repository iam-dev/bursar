// Result 1 of the evidence classification: configuration match of one registered demonstration,
// read at one block. It reports; it never changes or revokes anything, and it never states an
// execution result or an overall verdict. See docs/specs/10-inspector.md.
import { type Address, type Hex, encodeAbiParameters, getAddress, hexToBigInt, keccak256, pad, toHex } from "viem";
import { SENTINEL, permit2ReadAbi, poolReadAbi, rolesReadAbi, safeReadAbi, tokenReadAbi } from "./abi.js";
import { type Condition, type ReplayedState, NO_ROLE, checkCreation, fetchLogs, replay, sameHistory, scopeKey } from "./history.js";
import { L } from "./literals.js";
import { type Registration, findRegistration } from "./registry.js";
import { type Eip1193, EvidenceError, type PinnedBlock, PinnedReader, getBlock, rpcRequest } from "./rpc.js";
import type { Check, ConfigurationResult, InspectionResult, OperationalState, OtherRole, Reason, Severity, Warning } from "./types.js";

export interface InspectOptions {
  rpc: Eip1193;
  /** Second provider; required for public-chain evidence (F1). */
  secondaryRpc?: Eip1193;
  safe: Address;
  /** Optional requested identities; each must equal the registration. */
  roleKey?: Hex;
  agent?: Address;
  /** Block to inspect; latest at start if omitted. */
  block?: bigint;
  registry: readonly Registration[];
  logChunk?: bigint;
}

const OPERATOR_WITHIN_ALLOWANCE = new Set([28, 29, 30]); // WithinAllowance, EtherWithinAllowance, CallWithinAllowance
const KNOWN_OPERATORS = new Set([0, 1, 2, 3, 5, 6, 7, 8, 15, 16, 17, 18, 19, 20, 21, 22, 28, 29, 30]);
const KNOWN_PARAM_TYPES = new Set([0, 1, 2, 3, 4, 5, 6]);
const MAX_UINT128 = (1n << 128n) - 1n;

class Findings {
  checks: Check[] = [];
  reasons: Reason[] = [];
  warnings: Warning[] = [];

  /** Runs one check. An EvidenceError (RPC failure, malformed answer) makes the check unknown. */
  async run(id: string, label: string, body: (fail: (code: string, severity: Severity, message: string, evidence?: unknown) => void) => Promise<string | void>) {
    const before = this.reasons.length;
    let detail = "";
    const fail = (code: string, severity: Severity, message: string, evidence?: unknown) =>
      void this.reasons.push({ code, severity, check: id, message, evidence: evidence === undefined ? undefined : jsonSafe(evidence) });
    try {
      detail = (await body(fail)) ?? "";
    } catch (e) {
      if (e instanceof EvidenceError) fail(e.code, "unknown", e.message, e.evidence);
      else fail("internal-error", "unknown", e instanceof Error ? e.message : String(e));
    }
    const mine = this.reasons.slice(before);
    const status = mine.some((r) => r.severity === "unknown") ? "unknown" : mine.length > 0 ? "fail" : "pass";
    this.checks.push({ id, label, status, detail: detail || mine.map((r) => r.message).join("; ") });
  }
}

function jsonSafe(v: unknown): unknown {
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
}

const eq = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

function mappingSlot(key: Hex, keyType: "address" | "bytes32", base: bigint): Hex {
  return keccak256(encodeAbiParameters([{ type: keyType }, { type: "uint256" }], [key as never, base]));
}

function roleBase(roleKey: Hex): bigint {
  return hexToBigInt(mappingSlot(roleKey, "bytes32", BigInt(L.roles.rolesMappingSlot)));
}

/** The slot of a role's scope header for a scope key (target ‖ selector). */
function scopeSlot(roleKey: Hex, key: Hex): Hex {
  return mappingSlot(key, "bytes32", roleBase(roleKey) + BigInt(L.roles.roleStructOffsets.scopeConfig));
}

const POINTER_MASK = hexToBigInt(L.roles.scopeHeaderPointerMask);

/** The pointer to the stored condition bytes, from a scope header. */
function headerPointer(header: bigint): Address {
  return getAddress(pad(toHex(header & POINTER_MASK), { size: 20 }));
}

const PRESET_SCOPE_KEY = scopeKey(L.preset.target, L.preset.selector);
const isPresetTree = (c: Condition[]) => conditionsHash(c) === L.preset.conditionsHash.toLowerCase();
const isOneOff = (a: { refill: bigint; period: bigint }) => a.refill === 0n && a.period === 0n;

function wordAddress(w: Hex): Address {
  return getAddress(`0x${w.slice(-40)}`);
}

export function conditionsHash(c: Condition[]): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "tuple[]", components: [{ type: "uint8" }, { type: "uint8" }, { type: "uint8" }, { type: "bytes" }] }],
      [c.map((x) => [x.parent, x.paramType, x.operator, x.compValue] as const)],
    ),
  );
}

/** Whether a decoded tree refers to an allowance key; "undecodable" if it cannot be established (F6). */
export function treeUsesAllowance(c: Condition[], key: Hex): boolean | "undecodable" {
  let uses = false;
  for (const n of c) {
    if (!KNOWN_OPERATORS.has(n.operator) || !KNOWN_PARAM_TYPES.has(n.paramType)) return "undecodable";
    if (OPERATOR_WITHIN_ALLOWANCE.has(n.operator)) {
      // compValue is abi.encode(bytes32 allowanceKey); CallWithinAllowance and EtherWithinAllowance likewise.
      if (n.compValue.length !== 66) return "undecodable";
      if (eq(n.compValue, key)) uses = true;
    }
  }
  return uses;
}

async function modulesOf(reader: PinnedReader, at: Address, abi: typeof rolesReadAbi | typeof safeReadAbi): Promise<Address[]> {
  const [list, next] = (await reader.read(at, abi as typeof safeReadAbi, "getModulesPaginated", [SENTINEL, 50n])) as readonly [readonly Address[], Address];
  if (!eq(next, SENTINEL)) throw new EvidenceError("too-many-modules", `more than 50 modules on ${at}; not supported`);
  return list.map((a) => getAddress(a));
}

function emptyOperationalState(): OperationalState {
  return {
    storedAllowance: null,
    effectiveAllowanceWei: null,
    erc20ApprovalWei: null,
    permit2ApprovalWei: null,
    permit2Expiration: null,
    permit2Expired: null,
    safeWethWei: null,
    safeUsdcUnits: null,
  };
}

function scopeOfClaim(reg: Registration | undefined) {
  return {
    included: reg
      ? [
          `Role ${reg.roleKey} of Roles module ${reg.roles} on Safe ${reg.safe}, held by agent ${reg.agent}: its configuration compared with the Uniswap v3 single-hop preset (WETH to USDC, fee 500).`,
          "Safe owners, threshold, enabled modules, guard and fallback handler (other authority paths of the Safe).",
          "Other roles on the same Roles module: members, targets, and whether any tree refers to the preset's allowance key.",
          "Owner-held approvals of WETH to Permit2 and of Permit2 to the router, against the budget.",
        ]
      : [],
    excluded: [
      "Execution tests (result 2): not evaluated here.",
      "Overall role verification (result 3): not established here.",
      "The owner's own authority over the Safe, which is unrestricted by design.",
      "Other roles' permissions beyond their members, targets and the allowance-key scan; their condition trees are not interpreted.",
      "Approvals other than WETH to Permit2 and Permit2 to the router; other tokens held by the Safe.",
      "Economic outcomes of a swap (price, slippage, losses), and configuration changes after the inspected block.",
      "Any Safe, Roles module or contract version other than the pinned ones; any Safe not registered as a demonstration.",
    ],
    assumptions: [
      "The RPC provider answers each read for the block it is asked about (reads name the block by hash; the hash is read again at the end).",
      "Permission discovery depends on the completeness of the event history the providers returned. Contiguous ranges, emitter, ordering and duplicate checks do not prove that no event was omitted.",
    ],
    limitations: [
      "Configuration evidence only: a match does not show that a swap succeeds or that restricted calls are rejected.",
      "A lower remaining allowance is not evidence of how much was spent: the owner may have reset it.",
      "Storage reads cannot reveal mapping keys that no event names.",
      "Another role's condition tree is established only when it is the preset's tree (stored bytes compared with the literal); any other tree makes the result unknown.",
      "The effective allowance is one constraint among several: Safe funds, both approvals, the Permit2 expiry and the swap's conditions also limit what the agent can execute.",
      "ERC-20 approvals, Permit2 allowances and the Safe's funds belong to the Safe and are shared by every role and the owner; they are not held per role.",
    ],
  };
}

export async function inspect(o: InspectOptions): Promise<InspectionResult> {
  const f = new Findings();
  const reg = findRegistration(o.registry, o.safe);
  const op = emptyOperationalState();
  const otherRoles: OtherRole[] = [];
  let block: PinnedBlock | null = null;

  const result = (): InspectionResult => {
    const scope = scopeOfClaim(reg);
    if (reg?.source === "local-fork")
      scope.assumptions.push("Local-fork evidence: a local anvil fork of Base, read through one provider. It is not evidence about any public deployment.");
    const res: ConfigurationResult = f.reasons.some((r) => r.severity === "unknown")
      ? "unknown"
      : f.reasons.length > 0
        ? "permission mismatch"
        : f.checks.length > 0
          ? "matches preset"
          : "unknown";
    return {
      schemaVersion: 1,
      evidenceType: "configuration",
      source: reg?.source ?? null,
      result: res,
      block: block ? { number: block.number.toString(), hash: block.hash, timestamp: block.timestamp.toString() } : null,
      inspected: {
        safe: o.safe,
        roles: reg?.roles ?? null,
        roleKey: reg?.roleKey ?? o.roleKey ?? null,
        agent: reg?.agent ?? o.agent ?? null,
        owner: reg?.owner ?? null,
        registration: reg?.name ?? null,
      },
      checks: f.checks,
      reasons: f.reasons,
      warnings: f.warnings,
      operationalState: op,
      otherRoles,
      scopeOfClaim: scope,
      executionEvidence: "not evaluated",
      overallVerification: "not established",
    };
  };

  // Registration and identities (decision 2, F4).
  await f.run("registration", "Registered demonstration and requested identities", async (fail) => {
    if (!reg) return fail("unregistered", "unknown", `${o.safe} is not a registered demonstration; its configuration is outside the supported scope`);
    if (o.roleKey && !eq(o.roleKey, reg.roleKey)) fail("request-differs", "unknown", "the requested role key is not the registered one");
    if (o.agent && !eq(o.agent, reg.agent)) fail("request-differs", "unknown", "the requested agent is not the registered one");
    if (!eq(reg.roleKey, L.preset.roleKey)) fail("registration-role-key", "unknown", "the registration's role key is not the preset's");
    if (!eq(reg.allowanceKey, L.preset.allowanceKey)) fail("registration-allowance-key", "unknown", "the registration's allowance key is not the preset's");
    return `registration "${reg.name}" (${reg.source})`;
  });
  if (!reg) return result();

  // Block (F7).
  try {
    block = await getBlock(o.rpc, o.block ?? "latest");
  } catch (e) {
    await f.run("block", "Inspected block", async () => {
      throw e;
    });
    return result();
  }
  const reader = new PinnedReader(o.rpc, block);
  const R = reg.roles;
  const S = reg.safe;

  await f.run("source", "Evidence source and network", async (fail) => {
    const chain = await rpcRequest(o.rpc, "eth_chainId", []);
    if (typeof chain !== "string" || BigInt(chain) !== BigInt(L.chainId)) fail("wrong-chain", "unknown", `chain ID ${String(chain)} is not ${L.chainId}`);
    let isAnvil = false;
    try {
      const info = (await o.rpc.request({ method: "anvil_nodeInfo", params: [] })) as Record<string, unknown> | null;
      isAnvil = !!info && typeof info === "object";
    } catch {
      isAnvil = false;
    }
    if (reg.source === "local-fork" && !isAnvil) fail("source-mismatch", "unknown", "registered as local-fork but the node is not anvil");
    if (reg.source === "public-chain" && isAnvil) fail("source-mismatch", "unknown", "registered as public-chain but the node answers as anvil");
    return `chain ${L.chainId}, ${isAnvil ? "anvil (local fork)" : "not anvil"}`;
  });

  await f.run("dependencies", "Dependency contracts (code hashes, USDC implementation, pool)", async (fail) => {
    for (const [name, c] of Object.entries(L.contracts)) {
      const h = await reader.codeHash(c.address);
      if (!eq(h, c.codeHash)) fail("dependency-changed", "unknown", `${name} at ${c.address} does not have the expected code`, { found: h, expected: c.codeHash });
    }
    const impl = wordAddress(await reader.storage(L.contracts.usdc.address, L.usdcImplementationSlot));
    if (!eq(impl, L.contracts.usdcImplementation.address)) fail("usdc-implementation-changed", "unknown", `USDC proxy points at ${impl}`);
    const pool = L.contracts.poolWethUsdc500.address;
    const [t0, t1, fee, got] = [
      await reader.read(pool, poolReadAbi, "token0", []),
      await reader.read(pool, poolReadAbi, "token1", []),
      await reader.read(pool, poolReadAbi, "fee", []),
      await reader.read(L.contracts.v3Factory.address, poolReadAbi, "getPool", [L.contracts.weth.address, L.contracts.usdc.address, 500]),
    ];
    if (!eq(t0, L.contracts.weth.address) || !eq(t1, L.contracts.usdc.address) || fee !== 500 || !eq(got, pool))
      fail("pool-wiring", "unknown", "the WETH/USDC 0.05% pool is not wired as expected");
    return `${Object.keys(L.contracts).length} code hashes, USDC implementation and pool wiring as expected`;
  });

  await f.run("safe", "Safe: version, owners, threshold, modules, guard, fallback handler", async (fail) => {
    if (!eq(await reader.codeHash(S), L.safe.proxyRuntimeCodeHash)) return fail("safe-not-supported", "unknown", "not a Safe 1.4.1 proxy");
    if (!eq(wordAddress(await reader.storage(S, L.safe.singletonSlot)), L.contracts.safeL2Singleton.address))
      return fail("safe-not-supported", "unknown", "the Safe proxy does not use the 1.4.1 L2 singleton");
    if ((await reader.read(S, safeReadAbi, "VERSION", [])) !== L.safe.version) fail("safe-not-supported", "unknown", "Safe version is not 1.4.1");
    const owners = (await reader.read(S, safeReadAbi, "getOwners", [])).map((a) => getAddress(a));
    const threshold = await reader.read(S, safeReadAbi, "getThreshold", []);
    if (owners.length !== 1 || !eq(owners[0], reg.owner)) fail("safe-owners", "mismatch", `owners are [${owners.join(", ")}], expected exactly [${reg.owner}]`, owners);
    if (threshold !== BigInt(L.safe.threshold)) fail("safe-threshold", "mismatch", `threshold ${threshold}, expected ${L.safe.threshold}`);
    const modules = await modulesOf(reader, S, safeReadAbi);
    if (modules.length !== 1 || !eq(modules[0], R)) fail("safe-modules", "mismatch", `enabled modules are [${modules.join(", ")}], expected exactly [${R}]`, modules);
    const guard = await reader.storage(S, L.safe.guardSlot);
    if (hexToBigInt(guard) !== 0n) fail("safe-guard", "mismatch", `a guard is set (${wordAddress(guard)})`);
    const fb = wordAddress(await reader.storage(S, L.safe.fallbackHandlerSlot));
    if (!eq(fb, L.contracts.safeFallbackHandler.address)) fail("safe-fallback-handler", "mismatch", `fallback handler ${fb} is not the expected one`);
    return `1-of-1 Safe 1.4.1 owned by ${reg.owner}; only module ${R}; no guard; expected fallback handler`;
  });

  // History (F1) and replay (F2).
  let state: ReplayedState | null = null;
  await f.run("history", "Roles event history from creation to the inspected block", async (fail) => {
    const logs = await fetchLogs(o.rpc, R, reg.rolesCreationBlock, block!.number, block!.hash, o.logChunk);
    await checkCreation(o.rpc, reader, R, reg.rolesCreationBlock, S, logs);
    if (reg.source === "public-chain") {
      if (!o.secondaryRpc) fail("history-single-provider", "unknown", "public-chain evidence needs the history from a second provider");
      else {
        const second = await fetchLogs(o.secondaryRpc, R, reg.rolesCreationBlock, block!.number, block!.hash, o.logChunk);
        if (!sameHistory(logs, second)) fail("history-providers-differ", "unknown", "the two providers returned different histories");
      }
    }
    state = replay(logs);
    return `${logs.length} events from block ${reg.rolesCreationBlock} to ${block!.number}, replayed`;
  });

  const st = state as ReplayedState | null;
  if (st) {
    await crossCheck(f, reader, R, reg, st);
    await roleChecks(f, reader, reg, st, otherRoles);
  }
  await operational(f, reader, reg, op);

  // Block consistency at the end (F7).
  await f.run("block-consistency", "Inspected block unchanged during the inspection", async (fail) => {
    const again = await getBlock(o.rpc, block!.number);
    if (!eq(again.hash, block!.hash)) fail("block-changed", "unknown", `block ${block!.number} hash changed during the inspection`, { before: block!.hash, after: again.hash });
    return `block ${block!.number} ${block!.hash}`;
  });

  return result();
}

/** Replay and storage must agree for every replayed key and every expected key (F2). */
async function crossCheck(f: Findings, reader: PinnedReader, R: Address, reg: Registration, st: ReplayedState) {
  await f.run("roles-wiring", "Roles module: v2.1.1 proxy wired to the Safe, no unwrapper", async (fail) => {
    if (!eq(await reader.codeHash(R), L.roles.proxyRuntimeCodeHash)) return fail("roles-not-supported", "unknown", "not a Roles v2.1.1 minimal proxy");
    const [owner, avatar, target] = [
      await reader.read(R, rolesReadAbi, "owner", []),
      await reader.read(R, rolesReadAbi, "avatar", []),
      await reader.read(R, rolesReadAbi, "target", []),
    ];
    if (!eq(owner, reg.safe) || !eq(avatar, reg.safe) || !eq(target, reg.safe))
      fail("roles-wiring", "mismatch", `owner ${owner}, avatar ${avatar}, target ${target}; expected the Safe for all three`);
    if (!eq(st.owner, owner) || !eq(st.avatar, avatar) || !eq(st.target, target)) fail("replay-storage-disagree", "unknown", "replayed wiring differs from the module's state");
    const keys = new Set<Hex>([...st.unwrappers.keys(), PRESET_SCOPE_KEY]);
    for (const key of keys) {
      const adapter = await reader.read(R, rolesReadAbi, "unwrappers", [key]);
      const replayed = st.unwrappers.get(key) ?? "0x0000000000000000000000000000000000000000";
      if (!eq(adapter, replayed)) fail("replay-storage-disagree", "unknown", `unwrapper for ${key} differs between events and state`);
      if (hexToBigInt(adapter) !== 0n) fail("unwrapper-set", "unknown", `a transaction unwrapper is set for ${key}; unsupported`);
    }
    return "owner, avatar and target are the Safe; no unwrapper";
  });

  await f.run("replay-storage", "Event replay agrees with storage for every key", async (fail) => {
    let n = 0;
    const off = L.roles.roleStructOffsets;
    const roleKeys = new Set<Hex>([...st.roles.keys(), reg.roleKey.toLowerCase() as Hex]);
    for (const rk of roleKeys) {
      const base = roleBase(rk);
      const r = st.roles.get(rk);
      const members = new Map(r?.members ?? []);
      // The registered agent's membership is read from storage for every discovered role, even
      // where no event names it.
      if (!members.has(reg.agent)) members.set(reg.agent, false);
      for (const [m, v] of members) {
        const w = hexToBigInt(await reader.storage(R, mappingSlot(m, "address", base + BigInt(off.members))));
        if (w !== (v ? 1n : 0n)) fail("replay-storage-disagree", "unknown", `membership of ${m} in ${rk}: events say ${v}, storage says ${w}`);
        n++;
      }
      const targets = new Map(r?.targets ?? []);
      if (rk === reg.roleKey.toLowerCase() && !targets.has(getAddress(L.preset.target))) targets.set(getAddress(L.preset.target), { clearance: 0, options: 0 });
      for (const [t, v] of targets) {
        const w = hexToBigInt(await reader.storage(R, mappingSlot(t, "address", base + BigInt(off.targets))));
        if (w !== BigInt(v.clearance) + (BigInt(v.options) << 8n)) fail("replay-storage-disagree", "unknown", `target ${t} in ${rk}: events and storage differ`);
        n++;
      }
      const scopes = new Map(r?.scopes ?? []);
      const keys = new Set<Hex>([...scopes.keys(), ...(rk === reg.roleKey.toLowerCase() ? [PRESET_SCOPE_KEY] : [])]);
      for (const key of keys) {
        const header = hexToBigInt(await reader.storage(R, scopeSlot(rk, key)));
        const s = scopes.get(key);
        const count = header >> 240n;
        const options = (header >> 224n) & 0xffn;
        const wild = (header >> 216n) & 1n;
        const pointer = header & POINTER_MASK;
        const ok = !s
          ? header === 0n
          : s.kind === "wildcard"
            ? wild === 1n && options === BigInt(s.options) && count === 0n && pointer === 0n
            : wild === 0n && options === BigInt(s.options) && count === BigInt(s.conditions.length) && pointer !== 0n;
        if (!ok) fail("replay-storage-disagree", "unknown", `scope ${key} in ${rk}: events and storage differ`, { header: toHex(header) });
        n++;
      }
    }
    const allowanceKeys = new Set<Hex>([...st.allowances.keys(), reg.allowanceKey.toLowerCase() as Hex]);
    for (const key of allowanceKeys) {
      const [refill, maxRefill, period, balance, timestamp] = await reader.read(R, rolesReadAbi, "allowances", [key]);
      const a = st.allowances.get(key) ?? { refill: 0n, maxRefill: 0n, period: 0n, balance: 0n, timestamp: 0n };
      const same = a.refill === refill && a.maxRefill === maxRefill && a.period === period && a.balance === balance && (period !== 0n || a.timestamp === timestamp);
      if (!same) fail("replay-storage-disagree", "unknown", `allowance ${key}: events and storage differ`);
      n++;
    }
    const defaults = new Map(st.defaultRoles);
    if (!defaults.has(reg.agent)) defaults.set(reg.agent, NO_ROLE);
    for (const [m, rk] of defaults) {
      const w = await reader.read(R, rolesReadAbi, "defaultRoles", [m]);
      if (!eq(w, rk)) fail("replay-storage-disagree", "unknown", `default role of ${m}: events and storage differ`);
      n++;
    }
    const modules = await modulesOf(reader, R, rolesReadAbi);
    if (modules.length !== st.modules.size || modules.some((m) => !st.modules.has(m))) fail("replay-storage-disagree", "unknown", "Roles module list: events and storage differ", modules);
    return `${n + 1} keys compared`;
  });
}

async function roleChecks(f: Findings, reader: PinnedReader, reg: Registration, st: ReplayedState, otherRoles: OtherRole[]) {
  const rk = reg.roleKey.toLowerCase() as Hex;
  const role = st.roles.get(rk);
  const router = getAddress(L.preset.target);

  await f.run("agent", "Agent address", async (fail) => {
    const code = await reader.code(reg.agent);
    if (code.startsWith("0xef0100") && code.length === 48)
      fail("agent-7702-delegation", "unknown", `the agent address carries an EIP-7702 delegation to 0x${code.slice(8)}; unsupported`);
    else if (code !== "0x") fail("contract-agent", "unknown", "the agent address has contract code; unsupported");
    const owners = (await reader.read(reg.safe, safeReadAbi, "getOwners", [])).map((a) => getAddress(a));
    if (owners.includes(reg.agent)) fail("agent-is-owner", "mismatch", "the agent is an owner of the Safe");
    const modules = await modulesOf(reader, reg.safe, safeReadAbi);
    if (modules.includes(reg.agent)) fail("agent-is-safe-module", "mismatch", "the agent is a module of the Safe");
    return `externally owned address ${reg.agent}; not a Safe owner or module`;
  });

  await f.run("grants", "This role's grants: router scoped, execute with the preset's conditions only", async (fail) => {
    const targets = [...(role?.targets ?? new Map())].filter(([, t]) => t.clearance !== 0);
    if (targets.length === 0) fail("no-grant", "mismatch", "the role has no target in effect");
    for (const [t, v] of targets) {
      if (!eq(t, router)) fail("extra-target", "mismatch", `target ${t} is in effect for the role (${v.clearance === 1 ? "all functions" : "scoped"})`);
      else if (v.clearance !== L.preset.targetClearance) fail("target-not-scoped", "mismatch", "the router is allowed for every function, not scoped");
    }
    if (!targets.some(([t, v]) => eq(t, router) && v.clearance === 2)) fail("router-not-scoped", "mismatch", "the router is not scoped for the role");
    const effective = [...(role?.scopes.values() ?? [])].filter((s) => role?.targets.get(s.target)?.clearance === 2);
    const dormant = [...(role?.scopes.values() ?? [])].filter((s) => role?.targets.get(s.target)?.clearance !== 2);
    for (const s of dormant)
      f.warnings.push({ code: "dormant-scope", message: `a function scope for ${s.target} ${s.selector} is stored but not in effect (its target is not scoped); it takes effect again if the target is scoped` });
    const presetKey = scopeKey(router, L.preset.selector);
    for (const s of effective) {
      const key = scopeKey(s.target, s.selector);
      if (key !== presetKey) {
        fail("extra-function", "mismatch", `function ${s.selector} on ${s.target} is in effect for the role`);
        continue;
      }
      if (s.kind === "wildcard") {
        fail("execute-wildcard", "mismatch", "execute is allowed without conditions");
        continue;
      }
      if (s.options !== L.preset.executionOptions) fail("execution-options", "mismatch", `execution options ${s.options}, expected ${L.preset.executionOptions} (none)`);
      if (!isPresetTree(s.conditions)) fail("conditions-differ", "mismatch", "the condition tree is not the preset's");
    }
    if (!effective.some((s) => scopeKey(s.target, s.selector) === presetKey)) fail("execute-not-scoped", "mismatch", "execute is not scoped for the role");
    // Stored bytes (the form the contract checks against), compared with the literal.
    const header = await reader.storage(reg.roles, scopeSlot(rk, presetKey));
    const h = hexToBigInt(header);
    if (h !== 0n) {
      if (pad(toHex(h & ~POINTER_MASK & ((1n << 256n) - 1n)), { size: 32 }) !== L.roles.scopeHeaderWithoutPointer.toLowerCase())
        fail("stored-header-differs", "mismatch", "the stored scope header is not the preset's (count 12, options none, not wildcarded)", header);
      else {
        if (!eq(await reader.code(headerPointer(h)), L.preset.packedConditions)) fail("stored-conditions-differ", "mismatch", "the stored condition bytes are not the preset's");
      }
    }
    return `router ${router} scoped; execute (${L.preset.selector}) with the preset's 12 conditions, options none; stored bytes equal the literal`;
  });

  await f.run("membership", "Membership: the agent alone holds the role and no other role", async (fail) => {
    const members = [...(role?.members ?? new Map())].filter(([, v]) => v).map(([m]) => m);
    if (!members.includes(reg.agent)) fail("agent-not-member", "mismatch", "the agent is not a member of the role");
    for (const m of members) if (m !== reg.agent) fail("extra-member", "mismatch", `${m} is also a member of the role`);
    if (!st.modules.has(reg.agent)) fail("agent-not-enabled", "mismatch", "the agent is not an enabled module of the Roles module");
    for (const [k, r] of st.roles) if (k !== rk && r.members.get(reg.agent)) fail("agent-other-role", "mismatch", `the agent also holds role ${k}`);
    const d = st.defaultRoles.get(reg.agent);
    if (d && d !== NO_ROLE) fail("agent-default-role", "mismatch", `the agent has default role ${d}`);
    return "the agent is the only member, enabled, with no other role and no default role";
  });

  await f.run("allowance", "Allowance: one-off, within the budget", async (fail) => {
    const a = st.allowances.get(reg.allowanceKey.toLowerCase() as Hex);
    if (!a) return fail("allowance-missing", "mismatch", "no allowance is set for the preset's key");
    if (!isOneOff(a)) fail("periodic-allowance", "unknown", `refill ${a.refill}, period ${a.period}: a periodic allowance is unsupported for the one-off preset`);
    if (a.maxRefill !== MAX_UINT128) fail("allowance-max-refill", "unknown", `max refill ${a.maxRefill}: unsupported`);
    if (a.balance > BigInt(L.preset.budgetWei)) fail("allowance-above-budget", "mismatch", `balance ${a.balance} is above the budget ${L.preset.budgetWei}`);
    if (a.timestamp > reader.block.timestamp) fail("allowance-timestamp", "unknown", "allowance timestamp after the inspected block");
    return `one-off, balance ${a.balance} of budget ${L.preset.budgetWei}`;
  });

  await f.run("other-roles", "Other roles: no reference to the allowance key, agent not a member", async (fail) => {
    for (const [k, r] of st.roles) {
      if (k === rk) continue;
      const members = [...r.members].filter(([, v]) => v).map(([m]) => m);
      const targets = [...r.targets].filter(([, t]) => t.clearance !== 0).map(([address, t]) => ({ address, clearance: t.clearance === 1 ? ("target" as const) : ("function" as const), options: t.options }));
      otherRoles.push({ roleKey: k, members, targets, scopedFunctions: r.scopes.size });
      for (const s of r.scopes.values()) {
        if (s.kind !== "conditions") continue;
        const uses = treeUsesAllowance(s.conditions, reg.allowanceKey);
        if (uses === "undecodable") fail("other-role-undecodable", "unknown", `a tree of role ${k} cannot be checked for the allowance key`);
        else if (uses) fail("shared-allowance-key", "mismatch", `role ${k} spends the preset's allowance key (${s.target} ${s.selector})`);
        // The tree above comes from events. Its stored form can be established only when it is the
        // preset's tree (stored bytes depend on the tree alone, so they must equal the literal).
        // Any other tree is not decoded: its storage cannot be tied to its events, so unknown.
        if (!isPresetTree(s.conditions)) {
          fail("other-role-conditions-unverified", "unknown", `role ${k} has a condition tree for ${s.target} ${s.selector} other than the preset's; its stored form is not checked, so its permissions are not established`);
          continue;
        }
        const header = hexToBigInt(await reader.storage(reg.roles, scopeSlot(k, scopeKey(s.target, s.selector))));
        if (header === 0n || !eq(await reader.code(headerPointer(header)), L.preset.packedConditions))
          fail("replay-storage-disagree", "unknown", `role ${k}: the stored condition bytes for ${s.target} ${s.selector} differ from its events`);
      }
    }
    return otherRoles.length === 0 ? "no other role" : `${otherRoles.length} other role(s), listed as outside the verified scope`;
  });

  await f.run("approvals", "Owner-held approvals within the budget", async (fail) => {
    const budget = BigInt(L.preset.budgetWei);
    const erc20 = await reader.read(L.contracts.weth.address, tokenReadAbi, "allowance", [reg.safe, L.contracts.permit2.address]);
    const [amount] = await reader.read(L.contracts.permit2.address, permit2ReadAbi, "allowance", [reg.safe, L.contracts.weth.address, router]);
    if (erc20 > budget) fail("erc20-approval-above-budget", "mismatch", `WETH approval to Permit2 ${erc20} is above the budget`);
    if (amount > budget) fail("permit2-approval-above-budget", "mismatch", `Permit2 approval to the router ${amount} is above the budget`);
    return `WETH to Permit2 ${erc20}; Permit2 to router ${amount}; budget ${budget}`;
  });
}

/** Mutable operational state (F3): shown, never a reason for a match or a mismatch. */
async function operational(f: Findings, reader: PinnedReader, reg: Registration, op: OperationalState) {
  const warn = (code: string, message: string) => f.warnings.push({ code, message });
  try {
    const [refill, maxRefill, period, balance, timestamp] = await reader.read(reg.roles, rolesReadAbi, "allowances", [reg.allowanceKey]);
    op.storedAllowance = {
      balanceWei: balance.toString(),
      refillWei: refill.toString(),
      maxRefillWei: maxRefill.toString(),
      period: period.toString(),
      timestamp: timestamp.toString(),
    };
    // Effective allowance is established only for the supported one-off form (no refill, no
    // period); for anything else it stays unknown. No periodic calculation is attempted.
    const oneOff = isOneOff({ refill, period });
    op.effectiveAllowanceWei = oneOff ? balance.toString() : null;
    if (!oneOff) warn("effective-allowance-unknown", "The allowance is periodic (unsupported): its effective amount is not established; only the stored record is shown.");
    else if (balance === 0n) warn("allowance-exhausted", "The allowance balance is zero: the swap is currently unavailable.");
    const erc20 = await reader.read(L.contracts.weth.address, tokenReadAbi, "allowance", [reg.safe, L.contracts.permit2.address]);
    op.erc20ApprovalWei = erc20.toString();
    const [amount, expiration] = await reader.read(L.contracts.permit2.address, permit2ReadAbi, "allowance", [reg.safe, L.contracts.weth.address, L.preset.target]);
    op.permit2ApprovalWei = amount.toString();
    op.permit2Expiration = expiration.toString();
    op.permit2Expired = BigInt(expiration) < reader.block.timestamp;
    if (op.permit2Expired) warn("permit2-expired", "The Permit2 approval to the router has expired: the swap is currently unavailable.");
    if (amount === 0n || erc20 === 0n) warn("approval-exhausted", "An approval is zero: the swap is currently unavailable.");
    const weth = await reader.read(L.contracts.weth.address, tokenReadAbi, "balanceOf", [reg.safe]);
    op.safeWethWei = weth.toString();
    op.safeUsdcUnits = (await reader.read(L.contracts.usdc.address, tokenReadAbi, "balanceOf", [reg.safe])).toString();
    if (weth === 0n) warn("no-weth", "The Safe holds no WETH: the swap is currently unavailable.");
  } catch (e) {
    await f.run("operational-state", "Operational state", async () => {
      throw e;
    });
  }
}
