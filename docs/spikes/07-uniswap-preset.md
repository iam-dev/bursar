# #7 result: Uniswap permission preset with owner-held approvals

Fri 4 December 2026, Claude Code, branch `task/7-uniswap-preset`. Spec:
[docs/specs/07-uniswap-preset.md](../specs/07-uniswap-preset.md). Preset document:
[docs/presets/uniswap-v3-single-hop.md](../presets/uniswap-v3-single-hop.md).

## Outcome

The Phase 1 fixture is now built from one parameterised preset,
[`UniswapV3SingleHopPreset`](../../src/presets/UniswapV3SingleHopPreset.sol): the twelve-node
condition tree, the swap calldata, the six owner transactions and a condition-tree fingerprint.
The Phase 1 preset name delegates to it, so every #4 to #6 control runs against it.

**147 tests pass** on a fork of Base at block 65,890,000 (93 from Phase 1, unedited, plus 54 for
#7). Output, with the commit it was run on: [07-testrun.txt](07-testrun.txt). CI runs the same
suite on every push to the branch (`.github/workflows/ci.yml`; there is no `pull_request`
trigger, so the runs are listed under the branch, not under the pull request).

This is fork-test evidence for a described configuration. **It is not a configuration match on a
deployed role and not an overall role verification.** Nothing was broadcast to a public chain.
Issue #7 and the Notion task are closed by the builder, not here.

## Reproduce

```bash
git checkout task/7-uniswap-preset
git submodule update --init
export BASE_RPC_URL=<Base mainnet RPC URL>
forge fmt --check && forge clean && forge test
script/simulate.sh
script/signed-controls.sh
script/demo.sh --check
```

`script/simulate.sh` and `script/signed-controls.sh` rewrite the committed record files with new
block numbers and hashes; compare the outcome fields, then `git checkout docs/spikes/`. In the
final run only `blockHash`, `simulationBlock`, `minedInBlock` and `transactionHash` differed.

## "Done when", clause by clause

| Clause (Notion, issue #7) | Evidence | Kind |
| --- | --- | --- |
| Restricts target | `testFuzz_otherTargetRejected`, `test_safeAndRolesTargetsRejected`, #6 A1 to A5 | effective |
| Restricts function | `testFuzz_otherSelectorRejected`, `test_routerEntryPointsRejected`, `test_emptyCalldataRejected`, #6 A6 | effective |
| Restricts operation type and value | #6 A7, A8; `ExecutionOptions.None` in `test_grantedPermissionsEqualLiterals` | effective, granted |
| Restricts token pair (and fee tier) | `testFuzz_otherInputTokenRejected`, `testFuzz_otherOutputTokenRejected`, `testFuzz_otherFeeRejected`, `test_feeBoundaries`, #6 B7, B8, C6, C7 | effective |
| Restricts recipient | `testFuzz_recipientNotSafeRejected`, #6 B1 to B3 | effective |
| Restricts input allowance | `testFuzz_amountAboveAllowanceRejected`, `testFuzz_amountWithinAllowanceConsumesExactly`, `test_allowanceExhaustedThenOneWei`, #6 B4, B5 | effective |
| No overlapping unrestricted grant for the same function | granted: `test_grantedPermissionsEqualLiterals` (exactly five Roles logs, each equal to a literal; no `AllowTarget` or `AllowFunction`), `test_extraGrantIsVisible`. Effective: the rows above, `testFuzz_otherCommandRejected`, `test_everyNonZeroCommandRejected` | both, reported separately |
| The agent role cannot call approve | `test_approvalFamilyRejected` (ten calls), #6 A3, A4, signed records `erc20-approve` and `permit2-approve` | effective |
| Documented for reuse | `docs/presets/uniswap-v3-single-hop.md`; `test_otherPairChangesOnlyThePathNode`, `test_rolesAcceptsTreeForAnotherPair` | document |
| #6 controls pass against it | 93 Phase 1 tests unedited and passing; simulator and signed-control outcomes equal to the committed records on every field except block, hash and time values | regression |

**Granted and effective are two findings.** "Granted" is what the owner's six calls wrote into a
Roles module with no earlier grants, read from the logs. "Effective" is what a call from the agent
address (or signed by the agent) could execute in the tests. Neither stands in for the other. The
effective tests sample inputs by fuzzing next to fixed boundary cases; that is evidence, not a
proof that no input passes.

## Amendments and execution requirements

| Item | Where it is met |
| --- | --- |
| 1 Event signatures from the pinned source | `RolesEvents` in `test/PresetNoOverlap.t.sol`, read from `gnosisguild/zodiac-modifier-roles` at `6ccfb2c` and `zodiac-core` `v3.0.1` |
| 2 Independent expectations | `PresetLiterals` in `test/UniswapPreset.t.sol`: keys, addresses, selector, path bytes, the twelve nodes and the six calls are literals or hand-encoded. The effective tests build calldata from project constants through `ControlBase`; `test_demoParamsEqualLiterals` ties those constants to the literals |
| 3 Forbidden parameters on the permitted selector | seven parameter fuzz tests plus the #6 groups B and C |
| 4 Granted versus effective | separate test contracts (`PresetGrantedTest`; `PresetEffectiveTest`, `PresetAllowanceTest`, `PresetSignedRelayTest`) and the table above |
| 5 No criterion dropped for time | the log comparison worked; the storage fallback was not needed |
| 6 Refactor before new capability | commits `#7.1` and `#7.2` change structure only; `#7.3` onwards add |
| E1 Provenance | `test_eventTopicsAreInTheMastercopyCode`: all ten topic hashes occur in the mastercopy's runtime code, with a negative check of the search. Topic presence and matching logs only; see limits |
| E2 Storage fallback | not used |
| E3 Boundaries | `test_feeBoundaries`, `test_everyNonZeroCommandRejected`, `test_routerEntryPointsRejected`, `test_safeAndRolesTargetsRejected`, `test_allowanceExhaustedThenOneWei`, `test_ownerRefillRestoresTheBudget`, `test_refillOnPresetStateNeedsTheApprovalsToo`, `test_afterPermit2ExpiryTheSwapFailsDownstream`, `test_amountZero`, `test_shortCalldataDoesNotExecute`, and #6 B4 to B6, B11, C8 |
| E4 Blocking review | 7.4r record in the spec; gate accepted by the builder with conditions (below) |

## Gate conditions (builder, 7.4r)

| Condition | Done |
| --- | --- |
| Membership is the last owner call | `ownerCalls` order changed; `test_ownerCallsEqualLiteralCalls`, `test_grantedPermissionsEqualLiterals` and `test_noAgentAccessDuringApplication` updated; Phase 1 suite, simulator and signed controls rerun with identical outcomes |
| Preconditions documented for #9 and #10 | preset document, "Preconditions for applying it"; added as criteria to issues #9 and #10 |
| Signed-module relay reviewed and tested before final acceptance | `PresetSignedRelayTest`, five tests; source read at zodiac-core `v3.0.1` (`Modifier.moduleOnly`, `sentOrSignedByModule`, `SignatureChecker`) and Roles `PermissionChecker._authorize` |
| Permission bounds versus economic protection | preset document, "Limits" |
| Fingerprint described as condition-tree only | `conditionsHash` NatSpec, preset document, `test_fingerprintCoversTheTreeOnly` |
| Branch updated from `main` after #35 | merged; full suite rerun |
| No public-chain broadcast | none made |

## Final review items (builder, 7.7)

| Item | Done |
| --- | --- |
| Non-canonical calldata mutation tests committed | `PresetCalldataMutationTest`: `test_everyWordMutation` (258 variants: 201 rejected, 33 failed inside, 24 the bounded swap), `test_trailingData` (6 variants, all the bounded swap), `testFuzz_oneWordMutation`, `testFuzz_twoWordMutation`. Each call is given 30 million gas; running out of gas counts as rejected with nothing changed |
| ERC-1271 outside the MVP; agent must be an EOA | preset document, precondition 4; fail-closed criteria on issues #9 and #10 |
| Separate hardening issue for bytecode reproducibility | issue #37, not blocking |
| Clean verification on the final revision with the commit recorded | `07-testrun.txt` header names the tested commit |

## Observations worth keeping

1. **Roles emits five logs for the six calls**, not four: `assignRoles` enables the agent as a
   module of Roles (`EnabledModule`). `SetAllowance` carries the stored values: `maxRefill` 0
   becomes `type(uint128).max`, `timestamp` 0 becomes the block time. #10 must compare with those.
2. **The six calls revoke nothing.** A grant made earlier on the same role key survives and is
   usable (`test_preexistingGrantSurvives`). The preset is a supported configuration only on a
   fresh role key; detecting anything else is #10's job.
3. **A new allowance alone does not restore spending** after the budget is spent on the preset's
   own state: the approvals are consumed too. Roles allows the swap and it fails downstream in
   Permit2 with `InsufficientAllowance`. After the Permit2 expiry it fails with `AllowanceExpired`.
4. **One to three bytes of calldata** are stopped by Roles with `FunctionSignatureTooShort` before
   the target is looked at. It is a Roles error but not a permission condition; the classifier
   returns inconclusive for it, not an expected rejection.
5. **A zero input amount** is allowed by Roles (nothing consumed) and fails in the pool with
   `Error("AS")`.
6. **Signed relay.** A call signed by the agent can be submitted by anyone. It meets the same
   checks and each signature works once (`HashAlreadyConsumed`). A signature by a non-member, or a
   signed call altered by the relayer, is `NotAuthorized`.

## Reviews

- **Security-focused review (7.4r):** a fresh Claude agent, no blocking finding; ten findings
  handled as recorded in the spec.
- **Whole-branch review (7.6):** a third fresh Claude agent read the whole branch against the spec and ran the
  suite and the simulator. Nothing blocking; nine should-fix findings and five nits, all stale
  text or sentences without a test. All handled; the table is in the spec, "7.6 Whole-branch
  review". It did not run `script/signed-controls.sh` (rerun by the implementing session) and did
  not fetch the upstream sources cited.
- Both are AI reviews by agents with no part in the implementation. Neither is an audit.

## Limits and open items

- One pair executed (WETH to USDC, fee 500), one router version, single hop, exact input, a local
  fork at one block. Another pair is shown only as far as "Roles accepts the tree".
- **Source-to-bytecode equivalence is not established.** The Roles mastercopy was not recompiled
  from the pinned source (hardhat, solc 0.8.21, a patch script for the signature checker). Evidence
  is the pinned codehash, topic presence and matching logs. Reproducible compilation is tracked as
  post-MVP hardening in issue #37, outside the hackathon scope.
- **Signed relay, contract-signature form (ERC-1271) not tested.** It applies to a member that is a
  contract; the demonstration agent is an externally owned account. The exact zodiac package
  version compiled into the mastercopy is not established from source; the relay tests run
  against the deployed code.
- The Permit2 expiry is passed through as the owner gives it (zero is rejected); a past or short
  expiry is the owner's responsibility.
- Non-canonical encodings: `test/PresetCalldataMutation.t.sol` (added at the final review, 7.7)
  replaces the 7.4r reviewer's scratch tests. Sampled evidence, not a proof about every encoding.
- The supported agent is an externally owned account. A contract agent is unsupported; #9 and #10
  carry the check.
- Only WETH was executed as input token. Tokens with a non-standard `approve`, a transfer fee or
  rebasing were not tested.
- **Competitive validation is still outstanding** (Zodiac documentation and the UniClaw page could
  not be read from the session). No differentiation claim is made.
- Periodic allowance refill is #8. Deployment to Base is #9. Reading and comparing a live role,
  including the five preconditions and other authority paths, is #10.
- The price floor is the only price bound; see the preset document.
