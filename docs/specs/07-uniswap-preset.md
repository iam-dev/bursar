# Spec #7: Uniswap permission preset with owner-held approvals

Fri 4 December 2026, Claude Code. **Approved by the builder on 4 December (about 22:10) with the
six "Review amendments" and the four "Execution requirements" below.** Later sections take
precedence over earlier ones.
Issue [#7](https://github.com/iam-dev/bursar/issues/7), Notion task "Uniswap permission preset with
owner-held approvals" (P0, execution order 11). Branch `task/7-uniswap-preset`, from `main`.
Depends on #4 and #6 (both merged).

## Intent

Turn the Phase 1 test fixture into the one preset Bursar supports, written down so exactly that the
inspector (#10) can compare a live role with it byte for byte, the deployment (#9) can apply it
without re-deriving anything, and a reader can reuse it for another pair.

**Done when (Notion):** the preset restricts target, function, operation type, token pair,
recipient and input allowance; no overlapping unrestricted grant exists for the same function; the
agent role cannot call approve; documented for reuse.
**Additional criterion (issue #7, 3 Dec):** verified that no overlapping grant, unrestricted
execution path or agent-controlled approval exists within the claimed scope.
**Fixture versus preset (issue #7):** the #6 controls must pass against the preset.

## Not in scope

The cumulative-allowance and refill fuzz (#8) and its refill-enabled fixture; deployment to Base
(#9); reading a live role and comparing it (#10); any change to what the role allows; a second
router, a second direction, multi-hop paths or exact-out swaps; any new classifier field.
Nothing is broadcast to a public chain.

## Approaches considered

1. **Parameterised library; the experimental preset becomes a thin wrapper (chosen).** A new
   `UniswapV3SingleHopPreset` takes the pair, fee, floor, keys and budget as parameters and builds
   the same twelve-node tree. `ExperimentalWethUsdcPreset.conditions` and `swapCalldata` delegate to
   it, so every #6 test, `SwapLayout`, the classifier and the three shell scripts keep their imports
   and run against the preset unchanged. Smallest change that satisfies "the #6 controls must pass
   against it".
2. **Rename the experimental library in place.** One file fewer, but it touches about fifteen files
   (tests, classifier, scripts, spike documents) for no change in behaviour, and puts Phase 1
   evidence files out of step with the code they cite.
3. **Preset as a JSON document applied by a script.** Closest to how defi-kit publishes presets,
   but it needs a JSON-to-conditions encoder that nothing else in scope uses, and the fork tests
   could no longer build the tree directly.

## Design

### Files

| File | Responsibility |
| --- | --- |
| `src/presets/UniswapV3SingleHopPreset.sol` (new) | parameters, validation, condition tree, swap calldata, the owner's transaction list, fingerprints |
| `src/presets/ExperimentalWethUsdcPreset.sol` (changed) | `conditions`, `path` and `swapCalldata` delegate to the new library; `SwapLayout` and `SpikeParams` unchanged |
| `src/interfaces/IRoles.sol` (planned change, not made) | the Roles event topics live in the test's `RolesEvents` library instead |
| `test/utils/SpikeFixture.sol`, `script/DeployFixture.s.sol` (changed) | apply the preset by looping over the owner's transaction list |
| `test/UniswapPreset.t.sol` (new) | tree, validation, fingerprint |
| `test/PresetNoOverlap.t.sol` (new) | exact grant set, selector and target fuzz, approval family |
| `docs/presets/uniswap-v3-single-hop.md` (new) | the reusable document |
| `docs/spikes/07-uniswap-preset.md`, `docs/spikes/07-testrun.txt` (new) | result and evidence |

### Interface of `UniswapV3SingleHopPreset`

```solidity
struct Params {
    bytes32 roleKey;
    bytes32 allowanceKey;
    address tokenIn;
    uint24 fee;
    address tokenOut;
    uint256 floorX36;   // minimum tokenOut base units per tokenIn base unit, times 10^36
    uint128 budget;     // Roles allowance balance; also the ERC-20 and Permit2 approval amount
}
struct OwnerCall { address to; bytes data; }

bytes4 constant EXECUTE_SELECTOR = 0x3593564c;   // execute(bytes,bytes[],uint256)
uint8  constant V3_SWAP_EXACT_IN = 0x00;
address constant ROUTER = BaseAddresses.UNIVERSAL_ROUTER_2_1_2;

function validate(Params memory p) internal pure;
function path(Params memory p) internal pure returns (bytes memory);
function conditions(Params memory p) internal pure returns (ConditionFlat[] memory);
function swapCalldata(Params memory p, address recipient, uint256 amountIn, uint256 amountOutMin,
    uint256 hopFloorX36, uint256 deadline) internal pure returns (bytes memory);
function ownerCalls(Params memory p, address roles, address agent, uint48 permit2Expiry)
    internal pure returns (OwnerCall[] memory);
function conditionsHash(Params memory p) internal pure returns (bytes32);
function demoParams() internal pure returns (Params memory);
```

- `validate` reverts with `"floor"` when `floorX36 == 0`, `"budget"` when `budget == 0`, `"token"`
  when either token is the zero address or the two are equal, `"fee"` when `fee == 0`.
  `conditions` and `ownerCalls` call it first.
- `conditions` returns the twelve nodes documented at the top of
  `ExperimentalWethUsdcPreset.sol`, with the path built from `p`. Dynamic `EqualTo` values stay
  plain `abi.encode(value)` (spike #4, finding 1).
- `ownerCalls` returns exactly six calls. Every one is made by the Safe, on its owner's
  signature. The agent makes none of them. **The order below is the first approved order and is
  superseded:** at the 7.4r gate the builder required membership last, so `assignRoles` is now
  call 5 and `scopeTarget`, `scopeFunction` are calls 3 and 4 (see "7.4r gate outcome").

  | # | To | Call |
  | --- | --- | --- |
  | 0 | `tokenIn` | `approve(PERMIT2, budget)` |
  | 1 | `PERMIT2` | `approve(tokenIn, ROUTER, uint160(budget), permit2Expiry)` |
  | 2 | `roles` | `setAllowance(allowanceKey, budget, 0, 0, 0, 0)` |
  | 3 | `roles` | `assignRoles(agent, [roleKey], [true])` |
  | 4 | `roles` | `scopeTarget(roleKey, ROUTER)` |
  | 5 | `roles` | `scopeFunction(roleKey, ROUTER, EXECUTE_SELECTOR, conditions(p), ExecutionOptions.None)` |

- `conditionsHash` is `keccak256(abi.encode(conditions(p)))`. It is a fingerprint of the preset's
  input to `scopeFunction`, for the document and for #10. It is **not** claimed to equal anything
  Roles stores; how #10 reads the live configuration is decided in #10.
- `demoParams` returns `SpikeParams`' role key, allowance key, budget and floor with WETH, fee 500
  and USDC, so the fixture and the demo keep their Phase 1 values.

### No-overlap evidence

"No overlapping unrestricted grant" is shown two ways, and the result document keeps them apart:

1. **Granted permissions: what the owner's transactions wrote.** See amendments 1, 2 and 4.
2. **Effective permissions: what the agent can execute.** See amendments 3 and 4. Fuzz: any selector other than `EXECUTE_SELECTOR` on the router is
   rejected with `FunctionNotAllowed`; any target other than the router is rejected with
   `TargetAddressNotAllowed`. Approval family, each rejected with state unchanged:
   `approve`, `increaseAllowance` and `permit` on `tokenIn` and `tokenOut`; `approve`, `permit`
   (single) and `lockdown` on Permit2; and a router `execute` whose command is `PERMIT2_PERMIT`
   (`0x0a`), which the commands condition rejects.

Stated limit: the first test covers grants made by the preset on a role that had none. Grants made
before or after it, other roles, Safe owners and other modules are scope-of-claim checks (#10).

## Review amendments (builder review, 4 December)

The review approved the architecture in principle and required six changes. It was made from the
summary of this spec, not from the repository; final approval is the builder's, on this file.

**1. Roles event signatures come from the pinned source, not from memory.** Read by Claude Code on
4 December from `gnosisguild/zodiac-modifier-roles` at commit
`6ccfb2c63f35c661859467fe42c49bf879420edd`, the commit already pinned in `src/sim/KnownErrors.sol`
for version 2.1.1 (`packages/evm/contracts`):

| Event (no indexed parameters) | Source |
| --- | --- |
| `AllowTarget(bytes32 roleKey, address targetAddress, ExecutionOptions options)` | `PermissionBuilder.sol` 17 |
| `RevokeTarget(bytes32 roleKey, address targetAddress)` | `PermissionBuilder.sol` 22 |
| `ScopeTarget(bytes32 roleKey, address targetAddress)` | `PermissionBuilder.sol` 23 |
| `AllowFunction(bytes32 roleKey, address targetAddress, bytes4 selector, ExecutionOptions options)` | `PermissionBuilder.sol` 25 |
| `RevokeFunction(bytes32 roleKey, address targetAddress, bytes4 selector)` | `PermissionBuilder.sol` 31 |
| `ScopeFunction(bytes32 roleKey, address targetAddress, bytes4 selector, ConditionFlat[] conditions, ExecutionOptions options)` | `PermissionBuilder.sol` 36 |
| `SetAllowance(bytes32 allowanceKey, uint128 balance, uint128 maxRefill, uint128 refill, uint64 period, uint64 timestamp)` | `PermissionBuilder.sol` 44 |
| `AssignRoles(address module, bytes32[] roleKeys, bool[] memberOf)` | `Roles.sol` 26 |
| `SetDefaultRole(address module, bytes32 defaultRoleKey)` | `Roles.sol` 33 |

Three facts from the same source change the test as first drafted:

- `assignRoles` also calls `enableModule(module)` when the agent is not yet enabled
  (`Roles.sol` 79 to 81), so Roles emits **five** logs during the six owner calls, not four. The
  fifth comes from the zodiac-core `Modifier`, which is a dependency and was **not** read. Its
  event signature is read from the zodiac-core version that commit depends on during 7.4; until it
  is, 7.4 is blocked (amendment 5).
- `SetAllowance` is emitted with the normalised values: `maxRefill` 0 becomes
  `type(uint128).max`, `timestamp` 0 becomes the block time (`PermissionBuilder.sol` 167 to 176).
- `scopeTarget` stores clearance `Function` with options `None` (`PermissionBuilder.sol` 88 to 94).

Limit: this pins the published source at one commit. That the Base mastercopy was compiled from
that commit rests on the codehash pinned in `test/DeployedContracts.t.sol` and the published
deployment record (spike #4), not on a local recompilation. The test is the second check: it runs
against the deployed mastercopy on the fork, and a signature that the mastercopy does not emit
fails the exact count.

**2. Expected permissions are defined independently of the library.** The tests never compute an
expectation by calling `UniswapV3SingleHopPreset`. They state it as literals written in the test
file: the role key and allowance key as `keccak256` of their strings, the router as its address
literal, the selector as `0x3593564c`, the twelve condition nodes as a literal table (the pattern
of `PresetBuilder.t.sol::test_shape`), `ExecutionOptions.None`, the budget as `0.05 ether`. The
six owner calls are compared with calldata encoded by hand in the test. The logs are decoded and
compared with the same literals. A mistake in the library therefore shows as a difference, not as
agreement with itself.

**3. A permitted selector does not imply a permitted transaction.** The #6 groups B and C already
change one restricted value at a time on the permitted `execute` selector and run against the
preset through the wrapper. 7.4 adds fuzzed versions and the result document maps every restricted
parameter to its tests:

| Restriction | Fixed controls (#6) | Fuzz added in 7.4 |
| --- | --- | --- |
| recipient is the Safe | B1, B2, B3 | `testFuzz_recipientNotSafeRejected(address)` |
| input within the allowance | B4, B5, exact-budget success | `testFuzz_amountAboveAllowanceRejected(uint256)`, with approvals raised as in B4 |
| input token | B7 | `testFuzz_otherInputTokenRejected(address)` |
| output token | C6 | `testFuzz_otherOutputTokenRejected(address)` (fork assertion; the classifier stays inconclusive, as in C6) |
| fee tier | B8 | `testFuzz_otherFeeRejected(uint24)` |
| minimum output above zero | B6 | none: one boundary |
| payer is the Safe | B9 | none: one boolean |
| one command, no allow-revert flag | B10, C1 | `testFuzz_otherCommandRejected(uint8)` |
| per-hop price floor | B11 at and below the floor | `testFuzz_floorBelowOwnerFloorRejected(uint256)` |
| single hop, array lengths | C2 to C5, C7 | none |
| value and operation | A7, A8 | none |

Each fuzz test asserts the outer Roles `ConditionViolation` with the stated status and the
unchanged twelve-value state. The cumulative and refill behaviour of the allowance stays in #8.

**4. What "no overlap" means here.** Two separate findings, reported separately, neither standing
in for the other:

- **Granted permissions:** the complete list of permission writes Roles recorded while the preset
  was applied to a role with no earlier grants. Evidence: the decoded logs equal the literal
  expectation: one `SetAllowance`, one `AssignRoles`, one `ScopeTarget`, one `ScopeFunction`, zero
  `AllowTarget`, `AllowFunction`, `RevokeTarget`, `RevokeFunction` and `SetDefaultRole`, plus the
  one module-enable log.
- **Effective permissions:** what a call from the agent address can actually execute. Evidence:
  the positive control, the #6 matrix, the selector and target fuzz, the approval family and the
  parameter fuzz of amendment 3.

"No overlapping unrestricted grant" is claimed only when both hold. Fuzzing samples the input
space; it is evidence, not a proof of absence, and the documents say so.

**5. No security criterion is dropped by a time limit.** The 20-minute rule of the first draft is
withdrawn. If the log comparison cannot be completed, the alternative is to read the same writes
from the Roles proxy's storage on the fork and compare them with the literals. If neither is
complete, the granted-permissions finding is recorded as **blocked**, issue #7 stays open, the
"done when" is reported as not met, and work stops for the builder. A time limit may change the
method. It does not change the criterion.

**6. Refactoring is separated from new capability.** 7.1 and 7.2 change structure only and must
leave behaviour identical before 7.3 adds anything: no test file other than the fixture is edited,
the full suite passes, `script/simulate.sh` reproduces the outcomes of the committed #5 records (`script/demo.sh --check` validates them), and
`script/signed-controls.sh` gives the same eight outcomes.

**Execution (builder decision):** one implementer for all subtasks (Claude Code in the session).
An independent security-focused review by a fresh reviewer after 7.4, before the document is
written; its findings are fixed or listed as open in the result. A fresh whole-branch review after
7.6, before the pull request is opened. The builder merges.

**Permission given by the builder:** create and push `task/7-uniswap-preset` with this spec. No
implementation before approval, no public-chain broadcast, no merge.

## Execution requirements (builder, on approval, 4 December)

Approved without a further spec round. Four requirements for the implementation, and one on the
branch:

**E1. Dependency provenance.** The pinned source must be tied to the bytecode the tests run
against, not only to the commit named in `KnownErrors.sol`. Done in 7.4 as
`test_eventTopicsAreInTheMastercopyCode`: the `keccak256` of each of the nine signatures of
amendment 1 and of the module-enable event must occur in the runtime code of the Roles mastercopy
at the pinned fork block, whose codehash `test/DeployedContracts.t.sol` already pins. The
module-enable event is `EnabledModule(address module)`, `contracts/interfaces/IAvatar.sol` line 9
of `gnosisguild/zodiac-core` at tag `v3.0.1`, read on 4 December; the Roles package at the pinned
commit depends on `@gnosis-guild/zodiac-core` `^3.0.1`, so the exact resolved version is not
established from the source and the bytecode check is what ties it. Stated limit: the mastercopy
was **not** recompiled from the source and compared (the build is hardhat, solc 0.8.21, shanghai,
100 optimizer runs, with a patch script); topic presence plus the observed logs is the evidence,
and the result document says so.

**E2. Storage fallback.** If logs are replaced by storage inspection, the storage layout is first
established independently (from the pinned source and by writing a known value and reading it
back on the fork), and the inspection must be able to show an unexpected grant, not only confirm
the expected ones. A layout that is only assumed leaves the finding blocked.

**E3. Deterministic boundaries next to the fuzz.** Each fuzzed restriction also has fixed tests at
its edges. Existing: exact budget succeeds, budget + 1 wei (B4), sentinel (B5), minimum output 0
and 1 (B6), floor at and one below (B11), malformed encodings (C8). Added in 7.4:
`test_amountZero` (recorded as observed: Roles allows it, the allowance is not consumed, nothing is
swapped; never an expected rejection unless Roles rejects it), `test_feeBoundaries` (0, 499, 501,
`type(uint24).max`), `test_allowanceExhaustedThenOneWei` (after the whole budget is spent, 1 wei is
rejected with `AllowanceExceeded`), `test_ownerRefillRestoresTheBudget` (the owner's `setAllowance`
makes the next swap pass; the agent cannot call it). Periodic refill stays in #8.

**E4. The review after 7.4 blocks.** 7.5 does not start while a security finding of the 7.4r
review is unresolved. Work returns to the builder at that gate, and earlier if a mandatory
criterion is blocked.

**Branch.** The documentation commits that were on this branch (mentor-review decisions,
inspect-screen proof of concept, gate approval, scope decision) go to `main` through their own
pull request (#35). This branch starts from `main` and carries only #7. When #35 is merged, `main`
is merged in.

## Subtasks

Each is committed on its own, message prefixed with its number. Tests are written and seen failing
before the code that makes them pass.

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 7.0 | Spec and branch | this file approved by the builder | builder approval in the session or on issue #7 |
| 7.1 | Refactor: tree from the new library | `test/UniswapPreset.t.sol`: `test_demoTreeEqualsLiteralShape` (twelve literal nodes, amendment 2), `test_swapCalldataEqualsLiteral` (calldata of the positive control encoded by hand in the test). `ExperimentalWethUsdcPreset.conditions`, `path` and `swapCalldata` delegate. No other test file edited; behaviour identical (amendment 6) | `forge test`; `script/simulate.sh`; `script/signed-controls.sh` |
| 7.2 | Refactor: owner transaction list | `test_ownerCallsEqualLiteralCalls` (six hand-encoded calls, in order); `test_expiryZeroRejected`; `SpikeFixture.setUp` and `DeployFixture.run` loop over `ownerCalls`; behaviour identical (amendment 6) | same three commands |
| 7.3 | New: parameters and validation | `test_validateRejects` (as built: eight cases over the five revert strings `"key"`, `"floor"`, `"budget"`, `"token"`, `"fee"`); `test_otherPairChangesOnlyThePathNode` (cbBTC as `tokenOut`: nodes 0 to 7 and 9 to 11 byte-equal to the literals, node 8 equals the hand-encoded path); `test_floorIsComparedAsGiven`; `test_rolesAcceptsTreeForAnotherPair` | `forge test --match-contract UniswapPresetTest` |
| 7.4 | No-overlap evidence | `test/PresetNoOverlap.t.sol`. Granted: `test_grantedPermissionsEqualLiterals` (five Roles logs, amendments 1, 2, 4), `test_reapplyRewritesTheSameGrantsAndRestoresTheBudget`. Effective: `testFuzz_otherSelectorRejected(bytes4,bytes)`, `testFuzz_otherTargetRejected(address,bool,bytes)`, `test_approvalFamilyRejected` (ten calls), the seven parameter fuzz tests of amendment 3. Also E1 `test_eventTopicsAreInTheMastercopyCode` and the four E3 boundary tests. Blocked rule of amendment 5 applies | `forge test --match-contract "PresetNoOverlap" -vv` |
| 7.4r | Security-focused review | a fresh reviewer has read the library, the fixture and both new test files against this spec; every finding is fixed or listed as open | review record in the result document |
| 7.5 | Preset document and fingerprint | `docs/presets/uniswap-v3-single-hop.md` has: what the role may do in plain words; parameters and the floor formula with the WETH/USDC worked example (`F = P × 10^24`); the twelve-node table; the six owner calls; the demo fingerprint; how to reuse for another pair; limits. `test_demoFingerprint` pins `conditionsHash(demoParams())` to the constant printed in the document | `forge test --match-test test_demoFingerprint` |
| 7.7 | Final review items (added 4 December, see "7.7 Final review") | `test/PresetCalldataMutation.t.sol` holds every mutated variant to: rejected with nothing changed, failed inside with nothing changed, or the bounded swap; preset document states the EOA-agent precondition; #9 and #10 carry it as fail-closed criteria; hardening issue exists; clean run recorded with the tested commit | `forge test --match-contract PresetCalldataMutationTest -vv`; `forge fmt --check && forge clean && forge test` |
| 7.6 | Result, review and mirroring | `docs/spikes/07-uniswap-preset.md` maps each "done when" clause to tests, keeps granted and effective findings apart and lists limits and open items; clean `forge test` output saved; whole-branch review done; checklist on issue #7 and the Notion task; `AI-USE.md`; pull request opened | `forge fmt --check && forge clean && forge test` |

Order: 7.1, 7.2, 7.3, 7.4, 7.4r, 7.5, 7.6. Estimate about three hours with the two reviews.

## Review focus

Inputs no subtask above tests that are most likely to matter; each gets the stated test in the
named subtask.

1. **Token decimals other than 18 and 6.** The floor formula changes with the pair. 7.5 documents
   the general formula; 7.3 has `test_floorIsComparedAsGiven` (node 11 is `floorX36 - 1` for a
   non-demo value), so the library never rescales silently.
2. **`permit2Expiry` in the past or zero.** `ownerCalls` passes it through; Permit2 treats 0 as
   "this block only". 7.2 adds a `require(permit2Expiry > 0, "expiry")` and `test_expiryZeroRejected`; a past
   expiry is documented as the owner's responsibility.
3. **Applying the preset twice.** 7.4 has `test_reapplyRewritesTheSameGrantsAndRestoresTheBudget` (first named `test_reapplyLeavesOneGrant`): running the six calls a
   second time ends with the allowance reset to the budget and the positive control still passing.
   The document says reapplying refills the one-off allowance.
4. **`tokenIn` that returns no boolean from `approve`.** Out of scope for the supported pair; the
   document lists it under limits.
5. **A role key that already has grants.** Not testable as a preset property; stated as the limit
   above and handed to #10.

## Limits known in advance

- One router version, single-hop exact-in, one direction per role, Base only, a local fork at
  block 65,890,000.
- This is a description of a configuration and evidence that the agent's calls are rejected
  outside it. It is not a configuration match on a deployed role and not an overall role
  verification.
- The preset bounds the authorized input and sets a price floor. It does not protect against
  trading losses above that floor.

## 7.4r Security-focused review (4 December, about 21:45)

An independent reviewer (a fresh Claude agent with no part in the implementation, given the spec
and the diff and asked to break the permission model) read the code, read the Roles and router
sources and ran its own scratch tests. **It reported nothing blocking**: it could not construct
calldata that Roles accepts and that does anything other than the intended swap. It is one AI
review, not an audit.

What it executed and found sound: a sweep setting every 32-byte word of the positive calldata to
14 values (every call Roles accepted either failed inside with state unchanged or was the intended
swap to the Safe within the allowance and at or above the floor); the default-role path
(`NoMembership`); the agent calling the Safe directly.

| # | Finding | Severity | Handling |
| --- | --- | --- | --- |
| 1 | `ownerCalls` revokes nothing: a wider grant already on the role key survives, and the agent can use it. Reviewer also proposed moving `assignRoles` last | should-fix | **Precondition stated** in the NatSpec; `test_preexistingGrantSurvives` pins the limit; `test_noAgentAccessDuringApplication` shows no access before the last call on a fresh key. **Order not changed**: on a fresh key there is no window, with an earlier grant the order does not help, and the order is the builder-approved table. **Open for the builder**: whether to reorder anyway |
| 2 | The reapply test (then `test_reapplyLeavesOneGrant`) was vacuous on the allowance and compared topics only | should-fix | Fixed: spends first, compares log data with literals, asserts allowance and both approvals |
| 3 | Refill test passes only with raised approvals; on the preset's own state a new allowance alone does not restore spending | should-fix | Fixed: `test_refillOnPresetStateNeedsTheApprovalsToo`; NatSpec says calls 0 to 2 are needed |
| 4 | Fuzz would not hit the router's real entry points, the Safe or Roles as targets, or all command bytes | should-fix | Fixed: `test_routerEntryPointsRejected`, `test_safeAndRolesTargetsRejected`, `test_everyNonZeroCommandRejected` (all 255) |
| 5 | Comments claiming more than the evidence (topic presence, "any amount", "only the owner") | should-fix | Reworded to what was sampled or observed |
| 6 | Zero-amount observation logged, not pinned | note | Fixed: outer success and inner `Error("AS")` asserted |
| 7 | `validate` accepted a zero role key or allowance key; `ownerCalls` a zero agent | note | Fixed: `"key"` and `"agent"` checks and tests (additions to the approved `validate` list). A floor of 1 stays accepted and is documented as the owner's responsibility |
| 8 | An agent that moves the pool price around its own swap could push execution toward the floor; `amountOutMin > 0` adds nothing | note | **Carried to 7.5**: the preset document states that the floor, not the market price, bounds what a swap can lose, including agent-caused loss |
| 9 | Roles does not check the `inputs[0]` length word or trailing calldata; no divergence found | note | **Carried to 7.5** as a limit: non-canonical encodings of the permitted swap exist |
| 10 | The effective tests build calldata from project constants, cross-checked by `test_demoParamsEqualLiterals` | note | Accepted; stated in the result document (7.6) |

Not checked by the reviewer: the zodiac-core `Modifier` source (a signed-module relay path was not
tested); v4-periphery calldata masking (recalled, not read); recompilation of the mastercopy.
These stay open limits for the result document.

State when this record was written: 135 tests passed; the simulator reproduced the committed #5
outcomes; 7.5 had not started. The paragraph above and the "Order not changed" text in finding 1
are kept as written at the gate. What happened next is below.

## 7.4r gate outcome (builder, 4 December, about 21:50)

The builder reviewed the gate with another AI tool and sent the result as their decision:
**conditional approval to proceed with 7.5 and 7.6**. It is not final acceptance and not a merge
approval. Conditions and how each was met:

| Condition | Handling |
| --- | --- |
| `assignRoles` is the last owner call; literals and tests updated; Phase 1 regression rerun | Done in commit `#7.4r: gate conditions`. Order is now approvals (0, 1), `setAllowance` (2), `scopeTarget` (3), `scopeFunction` (4), `assignRoles` (5). This supersedes finding 1's "Order not changed" |
| Document for #9 and #10: fresh role key with no earlier grants or members, no unintended allowance-key sharing, no unintended agent roles or other execution privileges, correct Roles module configuration. Unexpected permissions must prevent a successful configuration verification; existing owner grants are not silently revoked | Preset document, "Preconditions for applying it"; criteria added to issues #9 and #10. `ownerCalls` revokes nothing |
| Zero-key and zero-agent validation | Approved as built |
| Bytecode provenance accepted with its limits stated; reproducible source-to-bytecode verification tracked separately | Limits stated in the preset and result documents. Not on the task list (scope is frozen); listed as an open item for the builder |
| Signed-module relay reviewed and regression-tested before final acceptance, or shown to be out of scope | `PresetSignedRelayTest` (five tests, ECDSA form) against the deployed mastercopy. This supersedes "a signed-module relay path was not tested" above. The contract-signature form is not tested |
| Preset document separates permission bounds from economic protection; covers non-canonical calldata, replenishment and the fresh-role preconditions | Preset document, "Limits" |
| `conditionsHash` kept, described as a condition-tree fingerprint only; #10 must not treat a matching hash as an overall match | NatSpec, preset document, `test_fingerprintCoversTheTreeOnly`, criterion on issue #10 |
| Task branch updated from `main` after #35; full verification rerun | Merged; rerun recorded in `docs/spikes/07-testrun.txt` |
| No public-chain broadcast | None made |

## 7.6 Whole-branch review (4 December, about 22:00)

A fresh Claude agent read the whole branch against this spec, ran the suite and the simulator and
made no edits. **Nothing blocking.** Nine should-fix findings and five nits, all about stale text
or sentences without a test; handled as follows.

| # | Finding | Handling |
| --- | --- | --- |
| 1, 2 | This spec still showed the old owner-call order and a gate text that was no longer true; the gate decision was recorded nowhere | Order marked superseded; "7.4r gate outcome" added above; entry in `docs/decisions.md` |
| 3 | Fixture comment listed the old order | Fixed |
| 4 | `AI-USE.md` times were ahead of the clock and the last row was incomplete | Times corrected from the commit log; row added |
| 5 | "After expiry the swap fails downstream" had no test | `test_afterPermit2ExpiryTheSwapFailsDownstream` added (Permit2 `AllowanceExpired`) |
| 6 | "Bursar reports short calldata as inconclusive" had no test | Classifier assertion added to `test_shortCalldataDoesNotExecute` |
| 7 | Non-canonical-encoding observations came from scratch tests not in the repository | Preset document now says so |
| 8 | Limits lacked the non-standard `approve` token and the past-expiry responsibility | Added |
| 9 | "Lowest authorized proceeds … 50 USDC" read as a loss bound | Reworded as arithmetic from the floor, not a tested result |
| 10, 11 | Verify commands and test names in this spec differed from the code | Corrected in place |
| 12 | Refill test logged the downstream cause without asserting it | Asserts Permit2 `InsufficientAllowance` |
| 13 | `test_reapplyLeavesOneGrant` claimed more than it asserts | Renamed `test_reapplyRewritesTheSameGrantsAndRestoresTheBudget` |
| 14 | "Nothing else" in the preset document was absolute | Qualified: through this role, given the preconditions |

Not checked by that reviewer: `script/signed-controls.sh` (rerun by the implementing session, see
the result document), the 7.4r scratch tests, the upstream source line citations.

## 7.7 Final review (builder, 4 December, about 22:05)

The builder sent a final implementation review made with another AI tool, which read the
repository on GitHub at commit `f89237d`: **accepted in principle, four items before merge**. No
functional scope is added (no further pairs or router versions).

| Item | Handling |
| --- | --- |
| 1. Keep the 7.4r calldata mutation tests as committed regression tests | The scratch tests no longer existed, so they were written again from the review's description: `test/PresetCalldataMutation.t.sol` (every word to fourteen values, trailing data, one-word and two-word fuzz). Not the reviewer's original files |
| 2. ERC-1271 outside the MVP; EOA agent required; unsupported agents fail closed in #9 and #10 | Preset document precondition 4; criteria added to issues #9 and #10 |
| 3. Separate non-blocking hardening issue for source-to-bytecode verification | Issue #37 |
| 4. Clean verification on the final revision with the commit recorded | `docs/spikes/07-testrun.txt`; CI run on the same push |

The review found no pull-request workflow runs. CI is triggered on `push` only (by design, #28),
so the runs exist per branch commit; the run for `f89237d` succeeded.
