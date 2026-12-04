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

## 5.5 Read-only simulation from the agent address

`script/simulate.sh` starts its own anvil on `127.0.0.1:8546`, forked from Base at block
65,890,000, deploys the #4 fixture there with anvil's unlocked development accounts, and sends one
JSON-RPC `eth_call` per control with `from` = the agent, all at the same block. The structured
responses are classified offline by `script/SimRecords.s.sol` with the 5.3 library. Records:
[05-simulation-records.json](05-simulation-records.json).

| Control | Outcome | Layer | Same as the 5.4 fork test |
| --- | --- | --- | --- |
| positive | authorized action succeeded | none | yes |
| recipient-agent | expected rejection, `ConditionViolation(ParameterNotAllowed)` | roles | yes |
| per-hop-floor | expected rejection, `V3TooLittleReceivedPerHop(0, …001, …000)` | downstream | yes, same arguments |
| minimum-output | expected rejection, `V3TooLittleReceived` | downstream | yes |
| unrelated-failure (scenario "safe-without-weth", state override) | inconclusive, `Error("TRANSFER_FROM_FAILED")` | downstream | yes |

**Result (a): read-only simulation reproduces the fork-test results.** No fallback is needed for
this step.

- Every record has `chainId` 8453, `source: "local-fork"`, `forkBlock` 65890000 and one shared
  `simulationBlock` and `blockHash`. The simulation block exists only on the local fork; its number
  and hash differ from run to run (anvil stamps new blocks with the current time), and the record
  states them.
- The launcher reads the latest block, the Safe's WETH and USDC, the agent's USDC, the Roles
  allowance, the Permit2 and ERC-20 allowances and the agent, owner and Safe nonces before and after
  the calls and stops if anything differs. Nothing differed.
- The unrelated-failure scenario uses an `eth_call` state override that sets the Safe's WETH balance
  to 0; the launcher first checks that the override took effect. It is recorded as its own scenario,
  with no baseline.
- Local-only safeguards: loopback URL fixed in the script; the port must be free; the node must
  answer as `anvil/…`, forked at the pinned block, at that block before deployment; the upstream URL
  is passed to anvil and then unset; forge gets no private key (`--unlocked`, development accounts);
  the script stops if a key variable is set. Nothing was sent to a public network.
- anvil v1.5.1 returns a reverted `eth_call` as `{"error": {"code": 3, "data": "0x…"}}`; the launcher
  reads that field and never parses terminal text.

## 5.6 Simulator failure modes

`script/simulate.sh --selftest` (no upstream RPC needed). Each case is classified as if it were a
positive control; all six are inconclusive with a stated cause. Records:
[05-selftest-records.json](05-selftest-records.json).

| Case | How it is produced | Cause recorded |
| --- | --- | --- |
| RPC unreachable | closed local port | RPC unreachable |
| RPC timeout | local listener that never answers | RPC timeout |
| Wrong chain ID | plain anvil started with chain ID 1 | wrong chain ID: node reports 1, expected 8453 |
| Missing block | `eth_call` at a block far ahead | RPC error -32602: BlockOutOfRangeError |
| Malformed response | local listener that answers with HTML | malformed RPC response |
| Invalid return data | valid JSON-RPC reply whose result is not a `(bool, bytes)` encoding | malformed return data |
