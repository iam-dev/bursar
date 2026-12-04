# Spike #6 result: fork tests, positive and negative controls

Fri 4 December 2026, Claude Code, branch `task/6-fork-controls`. Spec:
[docs/specs/06-fork-controls.md](../specs/06-fork-controls.md), approved by the builder with eight
amendments. **This document does not close the Phase 1 gate, issue #6 or the Notion task; the
builder decides.**

## Outcome

On the experimental #4 fixture, at Base block 65,890,000 on a local fork:

- The authorized swap succeeds, also as a transaction signed with the agent account's key. Seven
  rejected controls are signed as well (6.7): changed recipient, alternate router, transfer, ERC-20
  approve, Permit2 approve, unapproved token and over-allowance.
- 8 call-level controls and 11 single-field parameter controls (B1 from #4/#5, B2 to B11 here) are
  **expected rejections at the Roles layer**, each with the predicted decoded status and unchanged state.
- 10 of 11 structural controls are stopped by Roles with an established reason. Bursar's classifier
  reports all structural controls as inconclusive, as designed.
- **One control has no decoded reason: C8b** (path length beyond the data). It does not execute and state is
  unchanged, but the Roles call reverts with empty revert data, so no reason is decoded. 6.7
  narrowed it to the calldata bound of the path slice (below). The builder accepted it for the
  Phase 1 gate with that limitation; Bursar's classifier keeps reporting it as inconclusive.

`forge test`: 93 passed, 0 failed (58 before #6). No control executed an unauthorized action.

## Reproduce

```bash
git checkout task/6-fork-controls && git submodule update --init
export BASE_RPC_URL=<Base mainnet RPC URL>
forge test                                            # 93 tests
forge test --match-contract "CallLevelControls|ParameterControls|AllowanceControls|StructuralControls" -vv
script/signed-controls.sh                             # needs anvil, cast, curl, jq
```

Clean run on the tested commit: [06-testrun.txt](06-testrun.txt). Signed transactions:
[06-signed-records.json](06-signed-records.json).

## How the controls are run

Fork tests call `execTransactionWithRoleReturnData(..., shouldRevert = false)` **from the agent
address** (`vm.prank`) from one snapshot. That is execution as the agent, not a signature; signing
is shown separately in 6.5. Every rejected control asserts that twelve values did not move: the
Safe's WETH, USDC, cbBTC and ETH, the agent's WETH, USDC and ETH, the Roles allowance, the ERC-20
approvals to Permit2 and to the agent, and the Permit2 approvals to the router and to the agent.

## Group A: call-level rejections (`test/CallLevelControls.t.sol`)

The Roles status names the cause; no baseline is needed. All: expected rejection, layer roles.

| Control | Call | Decoded |
| --- | --- | --- |
| A1 alternate router | `SwapRouter02.exactInputSingle` WETH → USDC, to the Safe and to the agent | `TargetAddressNotAllowed` |
| A2 transfer | `WETH.transfer(agent, 0.01)` | `TargetAddressNotAllowed` |
| A3 ERC-20 approve | `WETH.approve(agent, max)` | `TargetAddressNotAllowed` |
| A4 Permit2 approve | `Permit2.approve(WETH, agent, max, expiry)` | `TargetAddressNotAllowed` |
| A5 ETH transfer | 1 wei to the agent (the Safe holds 1 ETH) | `TargetAddressNotAllowed` |
| A6 wrong selector | `execute(bytes,bytes[])` on the allowed router | `FunctionNotAllowed` |
| A7 value | the positive control with 1 wei | `SendNotAllowed` |
| A8 delegatecall | the positive control with operation 1 | `DelegateCallNotAllowed` |

A1 is run in a state where the Safe owner has approved SwapRouter02 for the swap amount, and the
test first shows that the same call **works when the owner sends it** (USDC arrives). Only the
agent's role stands in the way. A2 to A4 are rejected at the target level; they show the agent
cannot move or approve tokens directly, not a function-level approve restriction.

## Group B: single-field parameter rejections (`test/ParameterControls.t.sol`)

Each control is built from a typed description of the swap and differs from the positive control
in one 32-byte word. The test checks the semantic change (for the path: input token, fee and the
leading bytes of the output token separately) and that every other word is identical. The
classifier needs a successful baseline in the same state; each control is also shown to be
inconclusive when another field is declared or the baseline is missing.

| Control | Changed | Decoded |
| --- | --- | --- |
| B1 recipient = agent (`Attribution`, #5) | recipient | `ParameterNotAllowed` |
| B2 recipient = `address(1)` | recipient | `ParameterNotAllowed` |
| B3 recipient = `address(2)` | recipient | `ParameterNotAllowed` |
| B4 budget + 1 wei | amountIn | `AllowanceExceeded` |
| B5 CONTRACT_BALANCE sentinel (2^255) | amountIn | `AllowanceExceeded` |
| B6 amountOutMin = 0 | amountOutMin | `ParameterLessThanAllowed` |
| B7 input token cbBTC | first path word | `ParameterNotAllowed` |
| B8 fee tier 3000 | first path word | `ParameterNotAllowed` |
| B9 payerIsUser = false | payerIsUser | `ParameterNotAllowed` |
| B10 allow-revert flag (`0x80`) | commands | `ParameterNotAllowed` |
| B11 owner floor − 1 | minHopPriceX36[0] | `ParameterLessThanAllowed` |

Boundaries that are accepted: a per-hop floor equal to the owner floor (the positive control) and
`amountOutMin` = 1.

**Allowance isolation (B4, B5, `AllowanceControlsTest`).** The owner raises the ERC-20 and Permit2
approvals to 1 WETH and leaves the Roles allowance at 0.05 WETH. The test asserts that the Safe
balance and both approvals cover the attempted amount, and that a swap of **exactly the budget
executes** in that state and consumes the whole Roles allowance. Budget + 1 wei is then rejected by
the outer Roles `AllowanceExceeded`, not by Permit2 or the token.

For this, the classifier's `Field` enum has four more fixed positions (`AmountIn`, `PathHead`,
`PayerIsUser`, `Commands`), appended so the #5 numbers do not change. The differential rule is
unchanged; no free byte ranges.

`PathHead` is word-level attribution. The first path word holds the input token (20 bytes), the
fee (3 bytes) and the first 9 bytes of the output token, so "only this word differs" attributes a
rejection to the path word, not to one component. In these tests the component comes from the typed
builders and the component assertions (B7, B8). For calldata Bursar did not build, that is not enough.

## Group C: structural rejections (`test/StructuralControls.t.sol`)

The calldata differs in length or in more than one word. The test records where the call stopped
and asserts that the classifier answers inconclusive for every field.

| Control | Change | Stopped by | Reason established by the fork test |
| --- | --- | --- | --- |
| C1 extra command | commands `0x0000`, two inputs | Roles `ParameterNotAllowed` | yes |
| C2 empty `inputs` | zero elements | Roles `ParameterNotAMatch` | yes |
| C3 oversized `inputs` | two elements, one command | Roles `ParameterNotAMatch` | yes |
| C4 empty `minHopPriceX36` | zero elements | Roles `ParameterNotAMatch` | yes |
| C5 oversized `minHopPriceX36` | two elements | Roles `ParameterNotAMatch` | yes |
| C6 output token cbBTC | path spans two words | Roles `ParameterNotAllowed` | yes |
| C7 two-hop path | second hop appended | Roles `ParameterNotAllowed` | yes |
| C8a path offset outside `inputs[0]` | one offset word | Roles call reverts `CalldataOutOfBounds()` | yes, with the note below |
| C8b path length beyond the data | one length word | Roles call reverts, **empty revert data** | **no: open** |
| C8c floor-array offset = path offset | one offset word | Roles `ParameterNotAMatch` | yes |
| C8d `inputs[0]` offset outside the calldata | one offset word | Roles call reverts `CalldataOutOfBounds()` | yes, with the note below |

None was allowed by Roles and stopped downstream, so no control rests on the router rejecting what
Roles let through.

Note on C8a and C8d: `CalldataOutOfBounds()` is declared in Roles' `Decoder.sol` at the commit
pinned in `KnownErrors` (`6ccfb2c`), line 12, raised by `Decoder.word` when a word is read beyond
the calldata. Since 6.7 it is in the error catalogue as a Roles error: the classifier names it and
puts it at the Roles layer, and still answers **inconclusive**, because a decoder rejection of
malformed calldata is not a permission condition.

### C8b after the 6.7 investigation (timeboxed)

- Trace (`forge test --match-test test_C8b -vvvv`): the revert happens inside the Roles
  implementation (delegatecall from the proxy), before any call to the Safe or the router. No
  subcall, about 80k gas, revert data of length zero (now asserted).
- Pinned source: the path is compared with `EqualTo`, for which `PermissionChecker._compare`
  (line 552) hashes `Decoder.pluck(data, location, size)`, and `pluck` (line 176) is the calldata
  slice `data[location:location + size]` without a `CalldataOutOfBounds` check. Solidity reverts
  with empty data when a calldata slice ends beyond the calldata.
- Boundary test (`test_C8b_boundary`): a declared path length of `0x80`, the largest whose slice
  still ends inside the calldata, gets a decoded Roles `ParameterNotAllowed`. `0x81` gets the
  empty revert. The prediction from the source held on the first run.

What this establishes: the call is stopped inside Roles, before execution, exactly when the path
slice would leave the calldata. What it does not: a decoded reason. Empty revert data cannot be told
apart from other bare reverts by its content, so the classifier stays inconclusive and criterion 13
stays "partly".

**Builder decision, 4 December (`docs/decisions.md`):** accepted as sufficient fork-test evidence
for the Phase 1 gate with this limitation. The fork test shows the malformed call rejected before
execution; Bursar's classifier stays inconclusive for it, because empty revert data does not
establish the reason.

Predictions in the spec that held: every status in groups A, B and C1 to C7. C8 had no prediction;
the test pins what was observed so a change is noticed.

## 6.5 Signed agent transactions (`script/signed-controls.sh`)

On a local anvil fork at the pinned block, eight controls (three in 6.5, five added in 6.7) are
signed offline with the development key of the agent account (anvil's published test key, account
1), published as raw transactions to the loopback node and mined. The record keeps the signer
recovered from the signed transaction, the chain ID it was signed for, the receipt, the Safe's USDC
and WETH balances before and after, and the revert data of a read-only replay at the parent block.

| Control | Recovered signer = agent | Receipt | Replay revert data |
| --- | --- | --- | --- |
| Authorized swap | yes | status 1; Safe USDC 0 → 15.485820 | none |
| Proceeds redirected to the agent | yes | status 0 | `ConditionViolation(7, 0)` (ParameterNotAllowed) |
| Same swap through SwapRouter02 | yes | status 0 | `ConditionViolation(2, 0)` (TargetAddressNotAllowed) |
| WETH transfer to the agent | yes | status 0 | `ConditionViolation(2, 0)` (TargetAddressNotAllowed) |
| ERC-20 approve of WETH to the agent | yes | status 0 | `ConditionViolation(2, 0)` (TargetAddressNotAllowed) |
| Permit2 approve of WETH to the agent | yes | status 0 | `ConditionViolation(2, 0)` (TargetAddressNotAllowed) |
| Swap with cbBTC as input token | yes | status 0 | `ConditionViolation(7, 0)` (ParameterNotAllowed) |
| Swap of budget + 1 wei | yes | status 0 | `ConditionViolation(17, allowance key)` (AllowanceExceeded) |

Before the agent transactions, the owner raises the ERC-20 and Permit2 approvals to 1 WETH (setup
through the unlocked development owner account, not agent evidence), so the Roles allowance is the
only limit the over-allowance control can meet. The structural controls are not signed.

**Replay.** The fixture is deployed while the node reports chain 8453, as the fixture requires.
The script then sets the local node's chain ID to 31337 (`anvil_setChainId`), and every agent
transaction is signed for 31337 and checked before it is published, so a signed transaction is not
valid on Base. Raw signed transactions exist in a shell variable only; they are not written to a
file, a log or the records. Remaining limits: 31337 is the default ID of local development nodes,
so the transactions are replayable on another local node with the same state, which carries no
value; the fixture deployment itself is sent by an unlocked account and is not signed.

The key is a public test key on a local fork; no transaction was sent to a public network. In this
step SwapRouter02 has no owner approval; the "works for the owner" comparison is in the fork test
only. The script is not part of CI.

## Criteria from the #4 traceability table

| # | Criterion | Evidence | State |
| --- | --- | --- | --- |
| 4 | Unauthorized token or fee tier rejected | B7, B8, C6 | established |
| 5 | Extra commands or allow-revert flag rejected | C1, B10 | established |
| 6 | Incorrect payer rejected | B9 | established |
| 7 | Swap above the allowance rejected | B4, B5 | established |
| 10 | Empty minHopPriceX36 or price below floor rejected | C4, B11 | established |
| 11 | Unauthorized ERC-20 and Permit2 approvals rejected | A3, A4 | established (target level) |
| 12 | Unauthorized ETH transfers and delegatecalls rejected | A5, A7, A8 | established |
| 13 | Malformed and unexpected ABI encodings rejected | C8a, C8c, C8d; C8b rejected before execution without a decoded reason | **accepted by the builder with a limitation**; C8b inconclusive in the classifier |
| 17 | Router rejects execution below a correctly supplied floor | #5 `test_perHopFloor_isRouterRejection` | established in #5 |
| 18 | Empty and oversized inputs and floor arrays rejected | C2 to C5 | established |
| 19 | CONTRACT_BALANCE sentinel and recipients address(1), address(2) rejected | B5, B2, B3 | established |

Notion "done when": valid swap succeeds (yes, also signed); transfer (A2), changed recipient (B1 to
B3), over-allowance (B4), approve (A3, A4), unapproved token (B7, C6) rejected for the stated
reason; signed with the agent key: positive, changed recipient, alternate router, transfer, both
approves, unapproved token and over-allowance (6.7).
Issue #6: wrong target (A1), wrong selector (A6), prohibited operation (A8).

## Open, inconclusive and not done

- **C8b**: no decoded reason (empty revert data from the Roles call). 6.7 shows it stops inside
  Roles at the calldata bound of the path slice. Accepted by the builder with this limitation;
  not an established reason.
- **Structural controls in Bursar**: all group C controls are inconclusive in the reusable
  classifier. The reasons above come from the fork tests.
- **Signed evidence** exists for the authorized swap and seven rejected controls. The other
  controls, including all structural ones, were called from the agent address, not signed.
- **Alternative authority paths** (Safe owners, other enabled modules, other roles, the role's
  membership itself) are not tested here. They are outside the tested scope and belong to the
  scope-of-claim checks (#10).
- **Not in the read-only simulator**: `script/simulate.sh` still runs its five #5 controls.

## Limits

One pair and direction, the experimental fixture, a local fork at one pinned block. Execution-test
evidence only: no configuration match (#10) and no overall "verified bounded role". Nothing was run
against a Safe on public Base.

## Passed on

- **Builder:** C8b is decided (accepted with the limitation above). The Phase 1 gate itself is
  still the builder's to approve.
- **#7:** the typed swap description in `test/utils/ControlBase.sol` is the shape the preset's
  control builder needs. **#8:** the raised-approval state in `AllowanceControlsTest` is the
  fixture for cumulative and refill fuzzing.
- **Demo:** the alternate-router control is available for the "unapproved router" scenario
  (fork test and signed transaction); it is not yet in the simulator records the demo page reads.
