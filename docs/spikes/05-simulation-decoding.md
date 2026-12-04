# Spike #5 result: read-only simulation and revert-reason decoding

Fri 4 December 2026, Claude Code, branch `task/5-simulation-decoding`. Spec:
[docs/specs/05-simulation-decoding.md](../specs/05-simulation-decoding.md). In progress; sections
are filled in as the subtasks are completed.

## 5.1 Baseline

Branch created from the final `task/4-router-spike` head (`a9a977f`), because PR #26 was not yet
merged when work began (builder decision 2). To be reconciled with `main` after the merge. The 24
tests from #4 pass on this branch (forge 1.5.1-stable, fork block 65,890,000).

## 5.2 and 5.3 Error catalogue and classifier

`src/sim/KnownErrors.sol` (selectors, pinned upstream commits) and `src/sim/Classifier.sol` (pure
library). 5 catalogue tests and 18 classifier tests, two of them fuzz tests, cover every cell of the
classification table, the differential checks and malformed data.

## 5.4 Permission rejection versus downstream failure (fork, block 65,890,000)

`forge test --match-contract Attribution -vv`, 7 tests. Every control starts from the same snapshot
and goes through `execTransactionWithRoleReturnData(..., shouldRevert = false)` as the agent.

| Control | Change | Result | Layer | Decoded |
| --- | --- | --- | --- | --- |
| Positive | none | authorized action succeeded (15.485820 USDC out) | none | |
| Recipient | recipient word only | expected rejection | roles | outer revert `ConditionViolation(ParameterNotAllowed, 0)`; differential evidence valid |
| Per-hop price floor (criterion 17) | `minHopPriceX36[0]` = achievable price + 1; `amountOutMin` unchanged | expected rejection | downstream | inner `V3TooLittleReceivedPerHop(0, 1548582000000000000000000001, 1548582000000000000000000000)` |
| Minimum output | `amountOutMin` = output + 1; floor unchanged | expected rejection | downstream | inner `V3TooLittleReceived()` |
| Unrelated failure, scenario "safe-without-weth" | state: Safe holds no WETH; calldata unchanged | **inconclusive** | downstream | inner `Error("TRANSFER_FROM_FAILED")` |

Findings:

1. **Confirmed on the fork:** with `shouldRevert = false`, Roles returns `(false, data)` for a
   downstream failure and `data` is the router's own revert data. With `shouldRevert = true` the same
   call reverts with `ModuleTransactionFailed()` and the cause is lost (classified inconclusive).
2. **The router does not wrap these errors.** Universal Router 2.1.2 returned
   `V3TooLittleReceivedPerHop` and `V3TooLittleReceived` directly, not inside `ExecutionFailed`. The
   classifier still accepts one level of wrapping.
3. **The per-hop check is the one that fired:** the decoded `price` equals the positive control's
   output divided by the input (× 10^36), and `minPrice` equals the supplied floor. The per-hop
   result classified against the minimum-output expectation is inconclusive, and the other way round.
4. The recipient rejection is "expected rejection" only with the baseline and the declared field;
   without a baseline, or with the wrong field declared, the same revert is inconclusive.
5. Rejected and failed controls left the Safe's balances and the Roles allowance unchanged.
