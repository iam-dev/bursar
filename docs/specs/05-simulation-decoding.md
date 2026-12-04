# Spec: #5 Spike, read-only simulation and revert-reason decoding

[Issue #5](https://github.com/iam-dev/bursar/issues/5) ·
[Notion task](https://app.notion.com/p/4231bb1b70ea8104ad18def19b70f1bc) · Execution order 9 · P0 ·
Phase 1 "Prove it" · Proposed branch `task/5-simulation-decoding`.

Written 4 December 2026 by Claude Code. **Draft, awaiting builder approval.** No implementation
starts before approval. Push permission for the task branch is not yet given (see "Open questions").

## Problem

The #4 spike proved the enforcement path in fork tests: Roles lets the authorized swap through and
rejects a changed recipient. Bursar's product claim needs two more things before Phase 2:

1. The same allow and revert results must come out of a **read-only call from the agent address**
   (`eth_call`), because the live inspector and the UI cannot sign or broadcast as the agent.
2. A revert must be **attributed**. A Roles permission rejection is evidence that a restriction
   holds; a router, token or RPC failure is not. If they are mixed up, Bursar reports a pass it has
   not earned. CLAUDE.md: "Unexplained failures are shown as inconclusive, never as passes."

## Done when (Notion, source of truth)

> A read-only call from the agent address reproduces allow and revert results; the positive
> control and the attack simulations use the same block; permission reverts can be told apart from
> unrelated failures; otherwise the fallback is recorded.

Additional criterion on issue #5 (ChatGPT review applied by the builder, 3 Dec): each simulation
records chain ID, block number, caller, calldata and the decoded result.

Carried from the #4 implementation review (builder, 4 Dec): keep Roles permission rejections apart
from downstream execution failures; an unexplained revert is never an expected rejection; for #4
criterion 17, show that the router's price-floor check caused the revert.

## Goals

1. `eth_call` from the agent address, at one stated block, returns "allowed" for the positive
   control and a decoded Roles rejection for the recipient control, matching the #4 fork tests.
2. A classifier maps every simulation result to exactly one execution-test outcome (CLAUDE.md
   result 2): **authorized action succeeded / expected rejection / unexpected success /
   inconclusive**, with a stated cause.
3. Downstream failures (router, token, Permit2) are decoded and labelled as downstream, never as a
   permission rejection.
4. Every simulation produces one record: chain ID, block number, caller, target, calldata, raw
   result, decoded result, outcome.

## Non-goals

- The full negative-control matrix (transfer, approve, unapproved token, over-allowance, wrong
  target, wrong selector, delegatecall, malformed encodings): **#6**. #5 uses only the positive
  control, the recipient control from #4, and the two failure cases needed to prove the
  distinction (5.4).
- Configuration matching and the inspector: #10. Allowance fuzzing: #8. Revocation: #13.
- A front end, a TypeScript package or any new framework (not chosen yet; CLAUDE.md says confirm
  before scaffolding).
- Simulation on a pasted Safe: that is the end-of-Phase-1 builder decision, not this task.
- Any broadcast transaction. Everything runs against a local fork (anvil and forge).

## Findings this spec builds on

- **Roles exposes the inner revert data.** `execTransactionWithRoleReturnData(to, value, data,
  operation, roleKey, shouldRevert)` (Roles v2.1.1, `Roles.sol` line 184) runs authorization first;
  a permission failure reverts with a Roles error. With `shouldRevert = false`, an inner failure
  does **not** revert: it returns `(false, returnData)`, where `returnData` is the router's own
  revert data. With `shouldRevert = true` the same failure becomes `ModuleTransactionFailed()`,
  which hides the cause. The simulator therefore calls the `ReturnData` variant with
  `shouldRevert = false`. (Read from source in the #4 clone; to be confirmed on the fork in 5.4.)
- **Roles errors** (v2.1.1): `ConditionViolation(Status status, bytes32 info)`, `NoMembership()`,
  `ModuleTransactionFailed()`; a caller that is not an enabled module gets the Modifier's
  `NotAuthorized(address)` before any role check (#4 finding 4).
- **`ParameterNotAllowed` carries no field index** (`info` = 0; #4 finding 2). Attribution to a
  field is differential: the control changes exactly one field from the passing positive control,
  at the same block and starting state.
- **Router errors** (Universal Router 2.1.2 source): `V3TooLittleReceived()`,
  `V3TooLittleReceivedPerHop(uint256 hopIndex, uint256 minPrice, uint256 price)` (the price-floor
  check), `V3InvalidSwap()`, `TransactionDeadlinePassed()`, `SliceOutOfBounds()`,
  `ExecutionFailed(uint256 commandIndex, bytes message)` (wraps a failing command, so the decoder
  must look one level in). Which one surfaces for a failing command 0x00 is confirmed in 5.4.

## Classification rules

Inputs: what the control expects (allowed, or a specific Roles rejection), and what the simulation
returned. The rules are applied in order; the first match decides.

| # | Simulation result | Expected allowed | Expected Roles rejection with status S |
| --- | --- | --- | --- |
| 1 | RPC error, timeout, wrong chain ID, block not available, or records with differing blocks | inconclusive (cause: simulation not run as stated) | inconclusive (same) |
| 2 | Call returned `(true, data)` | **authorized action succeeded** | **unexpected success** |
| 3 | Reverted `ConditionViolation(S', info)`, S' = S, control differs from the positive control in exactly the intended field(s) | inconclusive (positive control rejected: cause "permission mismatch", shown, never a pass) | **expected rejection** (reason: Roles status S, decoded) |
| 4 | Reverted `ConditionViolation(S', info)`, S' ≠ S | inconclusive (as above) | inconclusive (rejected for a different reason than the one the control tests) |
| 5 | Reverted `NoMembership()` or `NotAuthorized(address)` | inconclusive (setup or membership problem) | expected rejection **only** if the control is designed to test membership or module access; otherwise inconclusive |
| 6 | Returned `(false, innerData)`: downstream failure, inner data decodes to a known router, Permit2 or token error | inconclusive (cause: downstream failure X, not a permission result) | inconclusive (Roles allowed the call; the failure is downstream) |
| 7 | Downstream failure with empty, unknown or truncated inner data; any other revert; `Panic`; `ModuleTransactionFailed()` | inconclusive (cause not established) | inconclusive (cause not established) |

**Router-check controls** (such as the price floor, #4 criterion 17) are a separate kind of control.
There the expected outcome is a decoded downstream rejection, for example
`V3TooLittleReceivedPerHop`, after Roles has allowed the call. The record states plainly that the
router, not Roles, enforced it. 5.4 includes one such control. The full set of these controls is
#6.

A Roles rejection is never inferred from "it reverted". A downstream failure is never counted as a
permission rejection.

## Subtasks

Each subtask ends with at least one commit of its own, prefixed `#5.N`. Commands assume
`export PATH=$HOME/.foundry/bin:$PATH` and `BASE_RPC_URL` set; the fork block is the #4 pin
(65,890,000) unless stated otherwise.

### 5.1 Setup: branch and baseline

- Create `task/5-simulation-decoding` from `main` once PR #26 is merged; if it is not merged yet,
  from `task/4-router-spike` head (rebased onto main after the merge). Check that the #4 suite
  passes on the new branch.
- **Done when:** the branch exists, contains the #4 fixture, and the 24 #4 tests pass.
- **Verify:** `git log --oneline -3 && forge test` → 24 passed.

### 5.2 Error catalogue

- `src/sim/KnownErrors.sol`: the selectors and signatures of every error in "Findings" above
  (Roles, Modifier, Universal Router, Permit2 `AllowanceExpired` / `InsufficientAllowance`,
  `Error(string)`, `Panic(uint256)`), and the Roles `Status` names.
- Test: each selector equals `bytes4(keccak256(signature))`, and each signature appears in the
  pinned source (Roles 2.1.1, Universal Router 2.1.2; source path and line recorded in a comment).
- **Done when:** every listed error has a selector test, and the Status enum order matches
  `IRoles.sol`.
- **Verify:** `forge test --match-contract KnownErrors -vv`.

### 5.3 Classifier (offline, no fork)

- `src/sim/Classifier.sol`: a pure library that takes the expectation and the raw result
  (`success`, revert data or `(innerSuccess, innerData)`) and returns `(Outcome, Cause, decoded
  fields)` per the table above, including one level of `ExecutionFailed` unwrapping.
- Unit tests with synthetic data for every row of the table, plus: empty revert data, 3-byte data,
  a known selector with truncated arguments, an unknown selector, `ConditionViolation` with an
  out-of-range status, and `ModuleTransactionFailed()`. Each must give the stated outcome; none of
  them may give "expected rejection".
- **Done when:** every row and edge case has a passing test.
- **Verify:** `forge test --match-contract Classifier -vv`.

### 5.4 Fork: permission rejection versus downstream failure

On the #4 fixture, from one starting state, call `execTransactionWithRoleReturnData(...,
shouldRevert = false)` as the agent and classify:

| Control | Change from the positive control | Expected outcome |
| --- | --- | --- |
| Positive | none | authorized action succeeded |
| Recipient | recipient = agent (one field) | expected rejection, `ParameterNotAllowed` (7) |
| Price floor | `amountOutMin` raised above the quoted output, or a floor above market but within the preset's `GreaterThan` bound | Roles allows it; downstream rejection decoded as the router's check (`V3TooLittleReceived` or `V3TooLittleReceivedPerHop`) |
| Unrelated failure | Safe's WETH balance set to 0 before the call (state change, calldata unchanged) | inconclusive, cause "downstream failure: token transfer", **not** a permission rejection |

Also confirm on the fork that `shouldRevert = true` turns the downstream case into
`ModuleTransactionFailed()` (classified inconclusive), which justifies the `ReturnData` choice.
Each test asserts the outcome and that no allowance or funds were consumed for the rejected and
failed cases.

- **Done when:** the four controls and the `shouldRevert` check pass, and the price-floor record
  names the router error.
- **Verify:** `forge test --fork-url $BASE_RPC_URL --match-contract Attribution -vvv`.

### 5.5 Read-only simulation from the agent address

- `script/DeployFixture.s.sol`: deploys the #4 fixture (Safe, Roles, role, preset, approvals) onto
  a **local anvil fork** of Base at the pinned block. Local only: the script refuses to run unless
  `block.chainid == 8453` and the RPC is `127.0.0.1` / `localhost`, and nothing is ever sent to Base.
- `script/simulate.sh`: reads the fixture addresses, takes one block number `B` (the block after
  the fixture deployment), and for each control runs `cast call --from <agent> --block B <roles>
  execTransactionWithRoleReturnData(...)`. It captures the raw result or revert data, has the 5.3
  classifier decode it (offline `forge script` call), and writes one JSON record per simulation:
  `chainId`, `block`, `caller`, `to`, `calldata`, `raw`, `decoded`, `outcome`, `cause`.
- **Done when:** the positive control is "authorized action succeeded", the recipient control is
  "expected rejection, ParameterNotAllowed", all records carry the same `block` and `chainId` 8453,
  and the outcomes match the 5.4 fork tests.
- **Verify:** `anvil --fork-url $BASE_RPC_URL --fork-block-number 65890000 &` then
  `script/simulate.sh` → `docs/spikes/05-simulation-records.json`; `jq '[.[].block] | unique |
  length' docs/spikes/05-simulation-records.json` → `1`.

### 5.6 Simulator failure modes

- The simulator turns infrastructure failures into "inconclusive" with a stated cause: RPC
  unreachable (dead port), timeout, wrong chain ID (anvil started with `--chain-id 1`), and a block
  number that does not exist. No record from these runs may read "expected rejection" or "authorized
  action succeeded".
- **Done when:** each of the four cases produces an inconclusive record with the right cause.
- **Verify:** `script/simulate.sh --selftest` (runs the four cases) → four inconclusive records.

### 5.7 Results, fallback and mirroring

- `docs/spikes/05-simulation-decoding.md`: what was reproduced, the records, the classification
  table as implemented, limits (one pair, demo-fixture only, local fork), and the items passed to
  #6, #10 and the front end.
- **If 5.5 does not reproduce the fork results**, record the fallback in the same document: the UI
  shows **recorded fork-test results** (cut-order level C), labelled as such. Whether live
  simulation on a pasted Safe stays in scope remains the builder's end-of-Phase-1 decision.
- Tick the subtasks on issue #5 and the Notion task; one `AI-USE.md` row; open a PR from
  `task/5-simulation-decoding` (the builder merges).
- **Done when:** the result document exists, the checklists match the commits, and the PR is open.
- **Verify:** `forge test --fork-url $BASE_RPC_URL` (all tests pass) and a clean re-run of
  `script/simulate.sh` with identical outcomes.

## Estimate

About 3 to 3.5 working hours: 5.1 to 5.3 about 1 h, 5.4 about 45 min, 5.5 and 5.6 about 1 h,
5.7 about 30 min. The feedback session is Fri 4 Dec 19:00; 5.1 to 5.4 can be ready before it.

## Risks

- **The cause of a failing command may arrive wrapped** (`ExecutionFailed`) or re-encoded by the
  Safe. 5.4 confirms the actual shape; the classifier handles one level of wrapping, and anything
  deeper is inconclusive.
- **`cast call` output for reverts** differs between versions; the script parses the revert data
  only, and the forge version (1.5.1-stable) is recorded with the results.
- **anvil fork block versus fixture block:** the fixture is deployed after the pinned block, so the
  simulation block `B` is later than 65,890,000. The records state `B`, and every simulation uses it.
- **Price-floor control** depends on the pool price at the pinned block; the test computes the
  bound from a quote at that block rather than hard-coding it.

## Open questions for the builder

1. **Push permission** for `task/5-simulation-decoding` (currently only `task/4-router-spike`).
2. **Base branch:** wait for PR #26 to be merged, or start from `task/4-router-spike` now and rebase
   after the merge? Recommendation: start from the task/4 head if #26 is not merged when work begins.
3. **Decoder language:** Solidity classifier plus `cast` (no new dependency, testable in forge)
   for this spike, ported to TypeScript when the front end framework is chosen. Recommendation:
   Solidity now. The alternative, a viem/TypeScript decoder now, would mean choosing a front-end
   stack early.
