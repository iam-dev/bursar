# #10 Inspector: exact match, block number, scope of claim (spec)

Drafted Sat 5 December 2026, about 01:10, by Claude Code. Amended about 01:15 after the builder
forwarded an independent ChatGPT review of the draft at `1504416` (conditional approval, eight
required amendments F1 to F8; "Review amendments" maps each). **Status: approved with these
amendments; implemented on the local fork (see "Result"); awaiting the builder's review.** Issue:
[#10](https://github.com/iam-dev/bursar/issues/10). Branch: `task/10-inspector`, started from
`main`.

**Goal:** given a registered demonstration (Safe, Roles module, role key, agent, owner), read the
live configuration at one stated block and answer result 1 of the evidence classification:
**matches preset**, **permission mismatch** or **unknown**, with every check, the reasons, the
operational state and the scope of the claim. It reports; it never changes or revokes anything.
It never outputs an execution result or an overall verdict.

## "Done when" (Notion, issue #10)

> Returns "matches preset" on the demo Safe and "unknown" on a modified one; shows the block read;
> names the inspected role; checks owner and module paths; lists additional roles and unsupported
> authority paths as outside the verified scope.

The ten additional criteria on the issue are kept and each maps to a check and a test below.

**Current status (6 Dec, #9.7):** the Base mainnet demo Safe is deployed and registered in `PUBLIC_REGISTRY`; the inspector reads it live and returns "matches preset" (configuration evidence only; `docs/deployments/base-mainnet-public-inspection.txt`). The "#9 deferred" text below is the record of the earlier decision.

**With #9 deferred** (builder, 5 December): "the demo Safe" is, for now, a Safe deployed on a
local fork of Base, and the evidence is labelled `local-fork`. The inspector runs on the mainnet
demo Safe once #9 is deployed and registered; until then the done-when is met on the fork only.

## Decisions (builder, via the forwarded review, 5 December)

1. **TypeScript + viem + Vitest** (`inspector/`). Solidity stays for fixtures and storage-layout
   reference tests. No Foundry at run time. This does not choose the interface framework.
2. **Registered demonstrations only.** An address that is not a registered demonstration gives
   "unknown (outside the supported demonstration)" even when its configuration looks identical.
   Regression fixtures are registered through a test-only registry, so each fails for its own
   modification and not for being unregistered.
3. **Branch:** `task/10-inspector` may be created and pushed.

## Not in scope

Execution tests (result 2, #12) and the overall verdict (result 3); the interface (#11); any other
preset, Roles or Safe version; periodic allowances; contract agents; arbitrary Safes; a general
condition interpreter; revoking or repairing anything; reading the #9 deployment record.

## Evidence sources

Roles v2.1.1 keeps members, targets and function scopes in internal mappings; a function's
conditions live in the code of a separate storage contract whose address is in the scope header.
The inspector combines:

1. **Event history** of the Roles module, from its creation to block N, replayed into effective
   state (below).
2. **Storage and calls at block N** for every key the replay produced, and for the expected keys.

Both come from the RPC provider. They are complementary evidence, not independent proofs.

### History completeness (F1)

- The registration names the module's **creation block**. The inspector requires no code at the
  module address at the previous block, code at the creation block, and the module's first logs
  to be its setup events (`OwnershipTransferred`, `RolesModSetup`, `Initialized`) in one
  transaction at that block, with `RolesModSetup` naming the registered Safe.
- Logs are fetched over `[creation block, N]` in contiguous ranges with no gap; every range must
  answer; every log must come from the module address, lie inside its range, not be `removed`,
  and have a unique `(blockNumber, logIndex)`; logs are processed in that order. Logs at N must
  carry N's block hash.
- Any event the pinned source does not define gives "unknown".
- For a `public-chain` demonstration, a second provider is required and both must return the same
  history; without it the result is "unknown" (history from one provider). On `local-fork` one
  provider is used and stated as an assumption.
- **Stated in every output:** these measures do not prove that no event was omitted; permission
  discovery depends on the completeness of the history the providers returned.

### Replay semantics (F2), from the pinned source

Read from `gnosisguild/zodiac-modifier-roles@6ccfb2c` (`PermissionBuilder.sol`, `Roles.sol`,
`PermissionChecker.sol`, `Periphery.sol`, `packers/BufferPacker.sol`, `Types.sol`) and zodiac-core
for the module list:

| Event | Effect replayed |
| --- | --- |
| `AllowTarget(role, target, options)` | `targets[role][target] = (Target, options)`: every function of the target |
| `ScopeTarget(role, target)` | `targets[role][target] = (Function, None)` |
| `RevokeTarget(role, target)` | `targets[role][target] = (None, None)`; **function scopes are not cleared** and become effective again if the target is scoped again |
| `AllowFunction(role, target, selector, options)` | `scope[role][target, selector] = wildcarded with options` |
| `ScopeFunction(role, target, selector, conditions, options)` | `scope[role][target, selector] = conditions with options` (replaces) |
| `RevokeFunction(role, target, selector)` | `scope[role][target, selector]` deleted |
| `AssignRoles(module, roles[], memberOf[])` | `members[role][module] = memberOf` per pair; also enables `module` if it was not |
| `SetDefaultRole(module, role)` | `defaultRoles[module] = role` (used by `execTransactionFromModule`) |
| `EnabledModule(m)` / `DisabledModule(m)` | module list of the Roles modifier |
| `SetAllowance(key, ...)` | allowance record replaced |
| `ConsumeAllowance(key, consumed, newBalance)` | allowance balance after an execution |
| `SetUnwrapAdapter(to, selector, adapter)` | unwrapper for `(to, selector)` |
| `OwnershipTransferred`, `AvatarSet`, `TargetSet`, `RolesModSetup`, `Initialized` | module wiring |
| `HashExecuted`, `HashInvalidated` | signature relay bookkeeping (a signed hash consumed or invalidated); no effect on any grant. Found in the mastercopy code at 10.1; added to the table then |
| any other topic | unknown |

**Effective authority** (`PermissionChecker._authorize`): a call by `m` under role `r` needs
`r != 0`, `members[r][m]`, `m` enabled as a module (or a valid signature relay); then, unless an
unwrapper is set, `targets[r][to]` must be `Target` (any function, its options) or `Function` with
a non-empty scope for the selector. Only the topics present in the mastercopy's code are accepted;
10.1 tests each against the deployed code.

Replay and storage must agree for every replayed key (members, targets, scope headers, allowances,
default roles, unwrappers, module list). Disagreement, unreadable storage or a transition not in
the table gives "unknown".

### One block (F7)

Block N is fixed first (given, or latest at start) with its hash H. Storage, code, balances and
calls are requested with the block hash (EIP-1898 `{blockHash: H}`); a provider that refuses that
form is answered with "unknown", never with `latest`. Logs are requested by number and checked as
above. H is read again at the end and must be unchanged. The output states the remaining
assumption: the provider answers for the block it is asked about.

## Expected values (F4, F8)

Expected values come from the registration and from literals, never from the inspected state:

- **Registration:** source (`local-fork` or `public-chain`), Safe, Roles module and its creation
  block, owner, agent, role key, allowance key.
- **Literals** (`inspector/src/literals.json`, one file read by both the TypeScript inspector and
  a Solidity fork test that checks each value at the pinned block): chain ID; code hashes of the
  Safe singleton and proxy, fallback handler, Roles mastercopy and its proxy code, router, Permit2,
  WETH, the USDC proxy and its implementation address and code hash, the pool (the same values as
  #9's `DeployPlan.sol`); the role key `keccak256("bursar.spike4.agent")`, allowance key
  `keccak256("bursar.spike4.WETH")`, router, selector `0x3593564c`, budget 0.05 WETH; the storage
  slot bases; the exact packed condition bytes of the preset's tree; the event topics.

The requested role key, allowance key, agent and Safe must equal the registration, and the
registration's role and allowance keys must equal the literals.

## Checks

**Fixed permission configuration** (all must hold for a match):

| Area | Matches only if | Otherwise |
| --- | --- | --- |
| Source and network | chain 8453; `local-fork` answers `anvil_nodeInfo`, `public-chain` does not | unknown |
| Dependencies | every literal code hash, the USDC implementation and the pool wiring hold | unknown |
| Safe (F5) | proxy of the 1.4.1 L2 singleton; owners exactly [registered owner]; threshold 1; modules exactly [Roles]; no guard; expected fallback handler | owners, threshold, modules or guard differ: permission mismatch |
| Roles wiring | proxy of the v2.1.1 mastercopy; owner = avatar = target = the Safe; no unwrapper set | wiring: mismatch; unwrapper: unknown (unsupported) |
| Agent | no code at N; not a Safe owner or module | code: unknown (unsupported); otherwise mismatch |
| This role's grants | target router scoped (`Function`); scope for `execute` with options None whose stored bytes equal the literal; no other target or function in effect | mismatch |
| Membership | the agent is the only member of this role, is an enabled module of Roles, holds no other role, and has no default role | mismatch |
| Allowance | refill 0, period 0, max refill = no cap; balance at most the budget; timestamp not after N | refill or period not 0: unknown (unsupported); balance above budget: mismatch |
| Other roles (F6) | every other role's scoped trees (decoded from their `ScopeFunction` events) are scanned for the allowance key; none refers to it; the agent is in none | refers to the key or holds the agent: mismatch; a tree that cannot be decoded: unknown |
| Approvals | ERC-20 Safe to Permit2 and Permit2 to router for WETH at most the budget | above budget: mismatch |

Other roles that pass are listed as outside the verified scope with their members and targets.
No condition tree other than the preset's is interpreted beyond the allowance-key scan.

**Mutable operational state (F3)** — read and shown prominently, never a reason for a match or
a mismatch while within the bounds above: remaining allowance balance (with the block timestamp),
ERC-20 and Permit2 approvals, Permit2 expiry and whether it has passed, Safe WETH and USDC
balances. An expired or exhausted approval or allowance is a **warning** ("the swap is currently
unavailable"), shown next to the result. A lower remaining allowance is not evidence of how much
was spent: the owner may have reset it.

### Classification

Precedence: **unknown** (any missing, inconsistent or unsupported evidence) over **permission
mismatch** (an established deviation) over **matches preset**. Every finding is kept in `reasons`
whatever the primary result, so a mismatch found next to missing evidence is still reported.

## Output (schema version 1)

```
{ schemaVersion: 1, evidenceType: "configuration", source: "local-fork" | "public-chain",
  result, block: {number, hash, timestamp}, inspected: {safe, roles, roleKey, agent, owner},
  checks: [{id, label, status: "pass" | "fail" | "unknown", detail}],
  reasons: [{code, severity: "unknown" | "mismatch", message, evidence}],
  warnings: [{code, message}],
  operationalState: {remainingAllowanceWei, allowanceTimestamp, erc20ApprovalWei,
    permit2ApprovalWei, permit2Expiration, permit2Expired, safeWethWei, safeUsdcUnits},
  otherRoles: [{roleKey, members, targets}],
  scopeOfClaim: {included, excluded, assumptions, limitations},
  executionEvidence: "not evaluated", overallVerification: "not established" }
```

Integers as decimal strings. The source label comes from the registration and is checked against
the node (chain ID alone cannot tell a fork from Base). Wording follows CLAUDE.md.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 10.0 | Spec, amendments, decisions | this file; decisions in `docs/decisions.md`; checklists on issue #10 and Notion | builder approval (given) |
| 10.1 | Literals pinned on the fork | `inspector/src/literals.json`; `test/InspectorLiterals.t.sol` checks every value at the pinned block: code hashes and implementation, slot bases (by reading the preset's writes), the stored condition bytes, and that each accepted event topic occurs in the mastercopy code | `forge test --match-contract InspectorLiteralsTest` |
| 10.2 | Fixtures and reader | `script/InspectorFixtures.s.sol` deploys on a local anvil fork the demo Safe and every variant; `inspector/` project with the block-pinned reader | `npm test` |
| 10.3 | History and replay | creation check, contiguous logs, replay table, storage cross-check | `npm test` |
| 10.4 | Classification, output, CLI | schema v1; `node inspector/dist/cli.js` prints the summary and writes the JSON | `npm test`; CLI on the fork |
| 10.5 | Regression tests | the cases below | `npm test` |
| 10.6 | Result and mirroring | result section mapping the done-when and each criterion to tests; `AI-USE.md`; checklists; CI runs the inspector tests; pull request. No `FEEDBACK.md` change (Roles and Safe only) | full suite and `npm test` |
| 10.7 | Corrections from the review of PR #42 (5 December) | (1) another role's condition tree is established only when it is the preset's tree, with its stored bytes compared with the literal; any other tree gives unknown; the agent's membership is read from storage for every discovered role; (2) the stored allowance record (balance, refill, max refill, period, timestamp) is reported, and the effective allowance only for the one-off form, otherwise unknown; (3) a storage answer must be a complete 32-byte word, never padded; a test for each | `npm test` on a fresh fork; CI |

### Regression cases (10.5)

Each variant is registered (test-only), so its result comes from its modification. Expected
reason codes are asserted, not only the result.

| Case | Expected |
| --- | --- |
| Demo Safe | matches preset |
| Demo after a 0.01 WETH swap by the agent | matches preset, remaining 0.04 WETH |
| Expired Permit2 approval | matches preset with a warning |
| Target revoked then scoped again; function revoked then scoped again with the same tree | matches preset |
| Target revoked (function scope left in storage) | mismatch |
| Unregistered copy of the demo | unknown |
| Wrong role key with the identical tree; correct key, wrong agent | mismatch |
| Extra owner; two owners with threshold 2 | mismatch |
| Extra Safe module; guard set | mismatch |
| Changed allowance (above budget) | mismatch |
| Periodic refill | unknown |
| Other role for the agent; second member of the role; default role for the agent | mismatch |
| Extra target; extra function; execute allowed as wildcard | mismatch |
| Another role's tree uses the allowance key | mismatch |
| Contract agent | unknown |
| Unwrapper set | unknown |
| ERC-20 approval above budget | mismatch |
| Changed USDC implementation | unknown |
| Wrong creation block (history not from creation) | unknown |
| Block hash changes during the inspection; storage at the block unavailable; malformed response; a log dropped or duplicated; an unknown event; event and storage disagree | unknown |
| A mismatch together with missing evidence | unknown, the mismatch kept in `reasons` |

## Result (10.6, Sat 5 December 2026)

**Evidence type: local fork only.** Everything below ran on a local anvil fork of Base at block
65,890,000 with fixtures deployed by `script/InspectorFixtures.s.sol`. No public deployment exists
(#9 deferred); the public registry in `inspector/src/registry.ts` is empty until #9 is deployed
and its read-back recorded. No transaction was sent to any public network.

Test runs: `forge test` 215 passed in 26 suites (9 of them `InspectorLiteralsTest`); `npm test`
in `inspector/` 40 passed in 3 files on a fresh fork (commit `f857dca` plus the scope wording of
the 10.6 commit, which no test asserts), about 106 seconds, most of it fixture deployment.

| Done when (Notion, issue #10) | Evidence |
| --- | --- |
| "matches preset" on the demo Safe | `regression.test.ts` "demo Safe"; CLI test; **local-fork demo only** until #9 |
| "unknown" on a modified one | periodic refill, contract agent, EIP-7702 agent, unwrapper, changed USDC implementation, wrong creation block, unregistered copy; other modifications give "permission mismatch" (below) |
| shows the block read | `block {number, hash, timestamp}` in every result; reads name the block by hash; hash read again at the end ("block hash changes" case) |
| names the inspected role | `inspected.roleKey`, `inspected.agent`, registration name |
| checks owner and module paths | Safe check (owners exactly the registered owner, threshold 1, modules exactly Roles, no guard, fallback handler); agent not an owner or Safe module |
| lists additional roles and unsupported authority paths as outside the verified scope | `otherRoles`, `scopeOfClaim.excluded` and `limitations` |

| Issue #10 criterion | Evidence |
| --- | --- |
| Fails closed | every fault case, unsupported configuration and unregistered Safe gives "unknown"; no test produces "matches preset" with any reason |
| Regression: missing data, changed allowance, extra authority path, inconsistent block reads | storage unavailable, log dropped; allowance above budget, periodic; extra owner, extra module, guard, other role; block hash changes |
| Unexpected permissions prevent a match | extra target, extra function, execute as wildcard, shared allowance key, agent in another role, default role, second member |
| A matching condition tree alone is never a match | wrong role key with the identical tree; wrong agent; stored bytes and role key checked separately |
| Reports, never revokes | the inspector issues reads only (`eth_call`, `eth_getStorageAt`, `eth_getCode`, `eth_getLogs`, block and chain reads); no sending or signing method in `inspector/src` |
| Contract agent is unknown | "contract agent"; also EIP-7702 delegation |
| Allowance record and block timestamp at the same block | both read at the pinned block hash; `operationalState.allowanceTimestamp` |
| Periodic refill unsupported | "periodic refill": unknown |
| Arithmetic panic never an expected rejection | execution evidence is #12; any periodic configuration is unknown here, so it stays unverified |
| More than one role fails closed; shared resources named | "agent holds another role"; scope limitation on approvals and funds shared by the Safe |

**Findings while building:**

- anvil's public development accounts 0, 1 and 2 carry an EIP-7702 delegation on Base at the
  pinned block (code `0xef0100` + `0x8a67b502…408a`). Used as an agent they are not plain
  externally owned accounts; the inspector reports "agent-7702-delegation" (unknown). The
  fixtures use fresh, code-free addresses unlocked on the local anvil only.
- The mastercopy also emits `HashExecuted` and `HashInvalidated` (signature relay); added to the
  replay table with no effect on grants.
- `RevokeTarget` leaves the function scope in storage, as the pinned source says: the
  "target revoked" fixture shows the scope stored but not in effect (mismatch, with a
  dormant-scope warning), and "re-scoped" matches again.

**10.7 corrections (review of PR #42, 5 December):** see the 10.7 row. Output schema v1 changed
before merge: `remainingAllowanceWei` and `allowanceTimestamp` became `storedAllowance` (the record)
and `effectiveAllowanceWei` (null when not established). The CLI now prints the limitations too.
Run: `npm test` 43 passed in 3 files on a fresh fork (new: other role with another tree, truncated
storage word, the agent's membership of another role missing from the events; periodic case now
asserts the stored record and an unknown effective allowance).

**Not done here:** execution evidence (#12), the interface (#11), the mainnet registration and a
second-provider run (#9), FEEDBACK.md (no Uniswap-specific finding; Roles and Safe only).

## Review amendments

| Finding | Where |
| --- | --- |
| F1 history completeness | "History completeness" |
| F2 replay semantics | "Replay semantics" |
| F3 fixed versus operational | "Checks", "Mutable operational state" |
| F4 expected identities | "Expected values" |
| F5 owners and threshold | Safe row |
| F6 allowance independence | Other roles row |
| F7 block consistency | "One block" |
| F8 fingerprints aligned with #9 | "Expected values"; 10.1 |
| Output contract, source label, precedence | "Output", "Classification" |
| Branch from `main` | done; the #9 draft is not in this branch |

## Limits known in advance

- Result 1 only; never "verified".
- Discovery depends on the providers' history; storage reads cannot reveal keys no event names.
- Roles v2.1.1, Safe 1.4.1 and the one preset only; anything else is "unknown".
- Local-fork evidence until #9 is deployed.
