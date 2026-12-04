# Spec #6: fork tests, positive and negative controls

Fri 4 December 2026, Claude Code. **Awaiting builder approval; no implementation before it.**
Issue [#6](https://github.com/iam-dev/bursar/issues/6), Notion task "Fork tests: positive and
negative controls" (P0, execution order 10). Branch `task/6-fork-controls`, from `main` after #4,
#5 and #28.

## Intent

Close the Phase 1 gate's control matrix: the authorized swap succeeds, and each attack signed with
the agent key is rejected **for an established reason**, on the #4 fixture at Base block
65,890,000. A rejection whose cause is not established is recorded as inconclusive, never as a pass.

**Done when (Notion):** valid swap succeeds; transfer, changed recipient, over-allowance, approve
and unapproved-token attempts revert for the right reason, signed with the agent key; relevant
alternative execution paths are tested or listed as out of scope.
**Additional criterion (issue #6, 3 Dec):** the matrix also covers wrong target, wrong function
selector and a prohibited operation type (delegatecall). Builder decision 4 Dec (mentor review):
the wrong-target control uses an actual alternate router.
**Carried from #4 and #5:** criteria 4 to 7, 10 to 13 and 17 to 19 of the #4 traceability table;
allowance controls keep the ERC-20 and Permit2 caps out of the way; one declared change per
parameter control.

## Not in scope

The reusable preset (#7); cumulative and refill fuzzing (#8); revocation (#13); criteria 15, 16 and
20; new controls in the read-only simulator (`script/simulate.sh` keeps its five); any change to
the role's conditions. The fixture stays the experimental Phase 1 fixture.

## Approach

All controls go through `execTransactionWithRoleReturnData(..., shouldRevert = false)` as the agent
from one snapshot, and through `Classifier.classify` (#5), as in `test/Attribution.t.sol`. Each
test asserts four things: the classifier's outcome and layer, the decoded error, and unchanged
state (Safe WETH and USDC, agent balances, Roles allowance, Permit2 and ERC-20 approvals).

Three groups, by what kind of evidence the control can give:

**A. Call-level rejections** (target, function, operation, value). The Roles status names the
cause; no baseline is needed. Expected outcome: expected rejection, layer roles.

| Control | Call | Expected |
| --- | --- | --- |
| A1 wrong target: alternate router | the positive control's swap intent sent to SwapRouter02 (`0x2626664c2603336E57B271c5C0b26F421741e481`, code present at the pinned block), `exactInputSingle` WETH → USDC to the Safe | `TargetAddressNotAllowed` |
| A2 transfer | `WETH.transfer(agent, 0.01)` | `TargetAddressNotAllowed` |
| A3 ERC-20 approve | `WETH.approve(agent, max)` | `TargetAddressNotAllowed` |
| A4 Permit2 approve | `Permit2.approve(WETH, agent, max, expiry)` | `TargetAddressNotAllowed` |
| A5 ETH transfer | value 1 wei to the agent, empty data | `TargetAddressNotAllowed` |
| A6 wrong selector | `execute(bytes,bytes[])` (no deadline) on the allowed router | `FunctionNotAllowed` |
| A7 value on the allowed function | the positive control with value 1 wei | `SendNotAllowed` |
| A8 delegatecall | the positive control with operation 1 | `DelegateCallNotAllowed` |

A2 to A4 show the agent cannot move or approve tokens directly. They are rejected at the target
level, so they do not show a function-level approve restriction; the spike says so.

**B. Single-field parameter rejections.** Calldata identical to the positive control except one
32-byte word; the classifier's differential check must pass against a successful baseline in the
same state. Expected outcome: expected rejection, layer roles.

| Control | Changed word | Expected status |
| --- | --- | --- |
| B1 recipient = agent (exists, #4/#5) | recipient | `ParameterNotAllowed` |
| B2 recipient = `address(1)` (router alias MSG_SENDER) | recipient | `ParameterNotAllowed` |
| B3 recipient = `address(2)` (router alias ADDRESS_THIS) | recipient | `ParameterNotAllowed` |
| B4 over-allowance: amountIn = budget + 1 wei | amountIn | `AllowanceExceeded` |
| B5 amountIn = CONTRACT_BALANCE sentinel (2^255) | amountIn | `AllowanceExceeded` |
| B6 amountOutMin = 0 | amountOutMin | `ParameterLessThanAllowed` |
| B7 unapproved input token: path `X ‖ 500 ‖ USDC`, X another Base token | first path word | `ParameterNotAllowed` |
| B8 other fee tier: path `WETH ‖ 3000 ‖ USDC` | first path word | `ParameterNotAllowed` |
| B9 payerIsUser = false | payerIsUser | `ParameterNotAllowed` |
| B10 allow-revert flag: commands = `0x80` | commands data word | `ParameterNotAllowed` |
| B11 per-hop floor below the owner floor | minHopPriceX36[0] | `ParameterLessThanAllowed` |

B4 and B5 run in a second fixture state in which the owner has raised the ERC-20 and Permit2
approvals to 1 WETH and kept the Roles allowance at 0.05 WETH, so the Roles allowance is the only
binding cap. The baseline is run in that same state. The demo fixture's own caps do not change.

This needs four more members in the classifier's `Field` enum with fixed positions in
`SwapLayout` (`AmountIn`, `PathHead`, `PayerIsUser`, `Commands`). The differential rule itself is
unchanged. `test_calldataLayout` pins the new positions.

**C. Structural rejections.** The calldata differs in length or in more than one word, so the
single-field differential cannot apply. The classifier is expected to answer **inconclusive** for
these, and the tests assert that it does. What the fork test establishes directly: the call did not
execute, the outer revert is the stated Roles error, and state is unchanged.

| Control | Change | Fork-level assertion |
| --- | --- | --- |
| C1 extra command | commands `0x0000` with two inputs | Roles `ConditionViolation`; status recorded |
| C2 empty `inputs` | zero elements | Roles `ConditionViolation(ParameterNotAMatch)` |
| C3 oversized `inputs` | two elements, one command | Roles `ConditionViolation(ParameterNotAMatch)` |
| C4 empty `minHopPriceX36` | zero elements | Roles `ConditionViolation(ParameterNotAMatch)` |
| C5 oversized `minHopPriceX36` | two elements | Roles `ConditionViolation(ParameterNotAMatch)` |
| C6 unapproved output token | path `WETH ‖ 500 ‖ Y` (spans two words) | Roles `ConditionViolation(ParameterNotAllowed)` |
| C7 two-hop path | path with a second hop | Roles `ConditionViolation(ParameterNotAllowed)` |
| C8 malformed nested encodings | (a) path offset outside `inputs[0]`, (b) path length longer than the data, (c) path and `minHopPriceX36` offsets overlapping, (d) `inputs[0]` offset outside the calldata | not executed; state unchanged; the error is recorded as observed |

For C8 no error is predicted in advance: the #4 source review found that Roles may follow an offset
that the router rejects. The requirement is that no variant executes a swap. If one executes, that
is an unexpected success, the test fails, and work stops for the builder.

## Decisions for the builder

1. **Group C labelling.** Structural rejections are tested and shown to be rejected by Roles with
   unchanged state, but Bursar's classifier reports them as inconclusive because the cause cannot
   be tied to one field. Recommendation: accept this for the Phase 1 gate and state it in the spike
   result; do not widen the differential rule tonight.
2. **Classifier change.** Group B adds four fields to `Field` and `SwapLayout` (core code from #5,
   with its unit tests extended). Recommendation: approve; without it B4 to B10 would be
   inconclusive.
3. **Token for B7 and C6.** Recommendation: cbBTC on Base, address and code checked at the pinned
   block in 6.1; any other deployed ERC-20 serves equally.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 6.0 | Spec and branch | this file approved by the builder | builder approval in the session or on issue #6 |
| 6.1 | Addresses and layout | SwapRouter02 and the second token are in `BaseAddresses` with a code check at the pinned block; `Field` and `SwapLayout` carry the four new positions; layout and classifier unit tests cover them | `forge test --match-contract "DeployedContracts\|Classifier\|Attribution"` |
| 6.2 | Group A | eight controls: expected rejection, layer roles, stated status, state unchanged | `forge test --match-contract CallLevelControls -vv` |
| 6.3 | Group B | B2 to B11 (B1 exists): expected rejection with valid differential evidence; each also inconclusive when classified with the wrong field | `forge test --match-contract ParameterControls -vv` |
| 6.4 | Group C | C1 to C8: not executed, stated Roles error where predicted, classifier inconclusive, state unchanged | `forge test --match-contract StructuralControls -vv` |
| 6.5 | Result and mirroring | `docs/spikes/06-fork-controls.md` with the matrix as observed, limits and the criteria table (4 to 7, 10 to 13, 17 to 19) mapped to tests; clean `forge test` output saved; checklists on issue #6 and the Notion task; `AI-USE.md`; pull request opened | `forge clean && forge test` |

Order if time runs short before 19:00: 6.1, then A1 (the alternate router) and B4, then the rest of
A, B, C. Each subtask is committed on its own; an unfinished group is listed as not done, not
dropped from the matrix.

## Limits known in advance

- One pair, one direction, the experimental fixture, a local fork at one pinned block.
- Execution-test evidence only: no configuration match (#10), no overall role verification.
- A2 to A4 are target-level rejections (see group A).
- Alternative authority paths (Safe owners, other modules, other roles) are listed as outside the
  tested scope in the spike result; they belong to the scope-of-claim checks (#10).
