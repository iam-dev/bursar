# Spike #5 result: read-only simulation and revert-reason decoding

Fri 4 December 2026, Claude Code, branch `task/5-simulation-decoding`. Spec:
[docs/specs/05-simulation-decoding.md](../specs/05-simulation-decoding.md). Complete; sections follow
the subtasks.

## Outcome

**Result (a): the read-only simulation reproduces the fork-test results.** A JSON-RPC `eth_call`
from the agent address, at one block of a local fork of Base, returns "allowed" for the authorized
swap and a decoded rejection for each negative control, and the classifier tells a Roles permission
rejection apart from a router rejection and from an unrelated failure. No fallback is recommended
for this step. Whether live simulation on a pasted Safe stays in scope remains the builder's
end-of-Phase-1 decision; nothing here decides it.

| Done when (Notion) | Evidence |
| --- | --- |
| A read-only call from the agent address reproduces allow and revert results | 5.5: five controls, same outcomes as the 5.4 fork tests |
| Positive control and attack simulations use the same block | 5.5: one `simulationBlock` and `blockHash` in every record, checked by the launcher |
| Permission reverts can be told apart from unrelated failures | 5.3 and 5.4: layer `roles` versus `downstream`; the unrelated failure is inconclusive |
| Otherwise the fallback is recorded | not needed (result a) |
| Each simulation records chain ID, block, caller, calldata, decoded result (issue #5) | [05-simulation-records.json](05-simulation-records.json) |
| Criterion 17 from #4: the router's price-floor check caused the revert | 5.4 and 5.5: `V3TooLittleReceivedPerHop` with decoded arguments |

## Reproduce

```bash
git checkout task/5-simulation-decoding && git submodule update --init
export BASE_RPC_URL=<Base mainnet RPC URL>
forge test                    # 58 tests: 24 from #4, 5 catalogue, 22 classifier, 7 fork attribution
script/simulate.sh            # needs anvil, curl, jq; writes docs/spikes/05-simulation-records.json
script/simulate.sh --selftest # no upstream RPC needed
```

Run on 4 December with forge and anvil 1.5.1-stable, solc 0.8.28, from `forge clean`: 58 tests
passed after the 5.8 fixes (54 before them). Output, tested commit and simulator output:
[05-testrun.txt](05-testrun.txt). The simulation block number and hash differ per run, as
explained in 5.5.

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
positive control; all are inconclusive with a stated cause (six cases here, eight after 5.8). Records:
[05-selftest-records.json](05-selftest-records.json).

| Case | How it is produced | Cause recorded |
| --- | --- | --- |
| RPC unreachable | closed local port | RPC unreachable |
| RPC timeout | local listener that never answers | RPC timeout |
| Wrong chain ID | plain anvil started with chain ID 1 | wrong chain ID: node reports 1, expected 8453 |
| Missing block | `eth_call` at a block far ahead | RPC error -32602: BlockOutOfRangeError |
| Malformed response | local listener that answers with HTML | malformed RPC response |
| Invalid return data | valid JSON-RPC reply whose result is not a `(bool, bytes)` encoding | malformed return data |

## 5.8 Review fixes (after the builder's implementation review)

| Finding | Fix | Test |
| --- | --- | --- |
| A downstream rejection passed on a selector match alone | It now needs the validated comparison with the successful baseline and the matching field; the per-hop error's arguments must describe the call (hop 0, reported minimum = supplied floor, price below it and not below the baseline's floor) | `test_downstreamNeedsEvidence`, `test_perHopFloor_isRouterRejection` |
| `Error(string)` recognised but not decoded | Offset, length, padding and printable content validated; the message is in the record (`"message": "TRANSFER_FROM_FAILED"`). `Error`, `Panic` and `ExecutionFailed` can never be an expected rejection | `test_errorStringAndPanic` |
| Arbitrary byte ranges could be declared | The control names a `Field`; positions are defined in `SwapLayout`; both calldatas must have the supported layout | `test_differential_broadRangeCannotEstablishRecipient`, `test_differential_needsTheSupportedLayout` |
| JSON-RPC envelope not fully checked | Reply must answer id 1 and hold exactly one of `result` and `error`; two new self-test cases (8 in total) | `script/simulate.sh --selftest` |
| Wrong-chain record showed only chain 8453 | Records carry `chainId` (intended) and `observedChainId` (reported by the node; 0 = none observed) | self-test records |
| Permit2 signatures unpinned | Uniswap/permit2 @ `cc56ad0f3439c502c246fc5cfcc3db92bb8b7219`, `src/interfaces/IAllowanceTransfer.sol` | `test_builtinsAndPermit2` |
| No saved test output for #5 | [05-testrun.txt](05-testrun.txt): tested commit, clean build, 58 tests, simulation and self-test output | |

The classifier still takes the baseline's outcome from its caller. In the simulator and the fork
tests that outcome is the classifier's own verdict for the positive control in the same run.

## 5.9 Cleanup pass (no behaviour change)

A quality review of the #4 and #5 code (reuse, simplification, efficiency, depth), applied where
the change was small and safe:

- One swap calldata builder, `ExperimentalWethUsdcPreset.swapCalldata`, with `SwapLayout` next to
  it and its selector taken from the preset. The fork fixture, the attribution tests and the
  simulation script had three copies.
- One `SpikeParams` library for the role key, allowance key, budget, floor and swap amounts,
  used by the fork fixture and both scripts (four copies before).
- Roles statuses come from the `Status` enum in `IRoles.sol`, not from bare numbers.
- The record's `expected` text is derived from the expectation the classifier is given; the
  launcher applies the state override from a `zeroSafeWeth` flag, not from the scenario text.
- The two forge scripts that talk to the local node no longer write its state into forge's RPC
  cache as Base blocks (`--no-storage-caching`).

Same 58 tests and the same simulation and self-test outcomes afterwards; see
[05-testrun.txt](05-testrun.txt) for the commit tested. Left as is, on purpose: the Safe and
preset set-up still exists once in the test fixture and once in the deploy script; the three ABI
tail validators in the classifier are not merged; per-error rules stay in the classifier; the
launcher keeps its own copy of the addresses and the fork block.

## Limits

- One pair and direction, the experimental #4 preset, the demo fixture on a **local fork**. Nothing
  here was run against a Safe on public Base, and no record is a public-chain block.
- Five controls only. The full negative-control matrix and malformed encodings are #6.
- This is execution-test evidence for those controls. It is not a configuration match (#10) and not
  an overall "verified bounded role".
- The baseline's "succeeded" outcome is the classifier's own verdict for the positive control in
  the same run. A caller that fabricates a baseline record can still mislead the comparison; the
  simulator, not the classifier, has to produce both records.
- A selector match is a decoded signature. The layer comes from where the data appeared (outer
  revert or inner data), which holds for calls sent to the Roles contract through
  `execTransactionWithRoleReturnData` with `shouldRevert = false`, and not for other entry points.
- `forge fmt` in the 5.2 commit also reformatted the #4 source and test files (whitespace only).

## Passed on

- **#6:** write each negative control as one declared calldata change against the positive control
  (`Range`), with its expectation type. Target, function, operation and send rejections need no
  baseline; parameter-level statuses do. Over-allowance controls must keep the ERC-20 and Permit2
  caps out of the way (#4 carry-over), or the result is a downstream failure, which the classifier
  now reports as inconclusive.
- **#10 / front end:** the record schema in the spec and `05-simulation-records.json` is the shape
  to show behind the "evidence" expand; `source`, `forkBlock` and `simulationBlock` must be shown
  as they are.
- **Porting the decoder:** `test/Classifier.t.sol` holds the vectors (every table cell, malformed
  data, layer mix-ups). A port to another language should pass the same vectors.
