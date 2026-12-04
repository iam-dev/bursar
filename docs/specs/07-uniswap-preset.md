# Spec #7: Uniswap permission preset with owner-held approvals

Fri 4 December 2026, Claude Code. **Draft: not yet approved by the builder.** No work starts on #7
until it is.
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
| `src/interfaces/IRoles.sol` (changed) | the Roles events the no-overlap test reads |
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
- `ownerCalls` returns exactly six calls, in this order. Every one is made by the Safe, on its
  owner's signature. The agent makes none of them.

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

1. **What the owner granted.** On a fresh Roles proxy, the test records every log Roles emits while
   the six owner calls run and asserts there are exactly four, one each of `SetAllowance`,
   `AssignRoles`, `ScopeTarget` and `ScopeFunction`, with the expected arguments, and none of
   `AllowTarget` or `AllowFunction`. The event signatures are added to `IRoles.sol` from the pinned
   Roles v2.1.1 source; a signature that does not match what the mastercopy emits fails the count,
   so it cannot pass silently.
2. **What the agent can do.** Fuzz: any selector other than `EXECUTE_SELECTOR` on the router is
   rejected with `FunctionNotAllowed`; any target other than the router is rejected with
   `TargetAddressNotAllowed`. Approval family, each rejected with state unchanged:
   `approve`, `increaseAllowance` and `permit` on `tokenIn` and `tokenOut`; `approve`, `permit`
   (single) and `lockdown` on Permit2; and a router `execute` whose command is `PERMIT2_PERMIT`
   (`0x0a`), which the commands condition rejects.

Stated limit: the first test covers grants made by the preset on a role that had none. Grants made
before or after it, other roles, Safe owners and other modules are scope-of-claim checks (#10).

## Subtasks

Each is committed on its own, message prefixed with its number. Tests are written and seen failing
before the code that makes them pass.

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 7.0 | Spec and branch | this file approved by the builder; permission to push `task/7-uniswap-preset` given | builder approval in the session or on issue #7 |
| 7.1 | Parameterised tree | `test/UniswapPreset.t.sol`: `test_demoTreeEqualsExperimentalShape` (the twelve `_check` assertions of `PresetBuilder.t.sol::test_shape` against `conditions(demoParams())`); `test_otherPairChangesOnlyThePathNode` (cbBTC as `tokenOut`: nodes 0 to 7 and 9 to 11 byte-equal, node 8 is `abi.encode(tokenIn ‖ fee ‖ cbBTC)`); `test_validateRejects` (four cases, the four revert strings); `test_swapCalldataEqualsExperimental`; `test_rolesAcceptsTree`. `ExperimentalWethUsdcPreset` delegates | `forge test --match-contract "UniswapPresetTest\|PresetBuilderTest"` |
| 7.2 | Owner transaction list | `test_ownerCallsAreTheSixInOrder` asserts each `to` and `data` against the table above; `SpikeFixture.setUp` and `DeployFixture.run` loop over `ownerCalls`; the whole existing suite passes with no test file edited other than the fixture | `forge test`, `script/simulate.sh --check`, `script/signed-controls.sh` |
| 7.3 | No-overlap evidence | `test/PresetNoOverlap.t.sol`: `test_ownerGrantsAreExactlyFour`; `testFuzz_otherSelectorRejected(bytes4)`; `testFuzz_otherTargetRejected(address)` (assumes not the router); `test_approvalFamilyRejected` (ten calls, each: stated Roles status, twelve-value state check from `ControlBase` unchanged) | `forge test --match-contract PresetNoOverlapTest -vv` |
| 7.4 | Preset document and fingerprint | `docs/presets/uniswap-v3-single-hop.md` has: what the role may do in plain words; parameters and the floor formula with the WETH/USDC worked example (`F = P × 10^24`); the twelve-node table; the six owner calls; the demo fingerprint; how to reuse for another pair; limits. `test_demoFingerprint` pins `conditionsHash(demoParams())` to the constant printed in the document | `forge test --match-test test_demoFingerprint` |
| 7.5 | Result and mirroring | `docs/spikes/07-uniswap-preset.md` maps each "done when" clause to a test and lists limits; clean `forge test` output saved; checklist on issue #7 and the Notion task; `AI-USE.md`; pull request opened | `forge fmt --check && forge clean && forge test` |

Order: 7.1, 7.2, 7.3, 7.4, 7.5. Estimate about two hours. If 7.3's log test cannot be made to
match the mastercopy's events within 20 minutes, it is recorded as not done and the fuzz and
approval tests stand alone; the Notion "done when" is then reported as met by behaviour only.

## Review focus

Inputs no subtask above tests that are most likely to matter; each gets the stated test in the
named subtask.

1. **Token decimals other than 18 and 6.** The floor formula changes with the pair. 7.4 documents
   the general formula; 7.1 adds `test_floorIsComparedAsGiven` (node 11 is `floorX36 - 1` for a
   non-demo value), so the library never rescales silently.
2. **`permit2Expiry` in the past or zero.** `ownerCalls` passes it through; Permit2 treats 0 as
   "this block only". 7.2 adds a `require(permit2Expiry > 0, "expiry")` and its test; a past
   expiry is documented as the owner's responsibility.
3. **Applying the preset twice.** 7.3 adds `test_reapplyLeavesOneGrant`: running the six calls a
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
