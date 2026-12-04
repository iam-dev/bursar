# Spec: #5 Spike, read-only simulation and revert-reason decoding

[Issue #5](https://github.com/iam-dev/bursar/issues/5) ·
[Notion task](https://app.notion.com/p/4231bb1b70ea8104ad18def19b70f1bc) · Execution order 9 · P0 ·
Phase 1 "Prove it" · Branch `task/5-simulation-decoding`.

Written 4 December 2026 by Claude Code. **Approved by the builder on 4 December with six
amendments** (ChatGPT review forwarded by the builder), all applied below; no further approval
round is needed while the work stays inside them. Push permission: `task/5-simulation-decoding`
(and `task/4-router-spike`) only; no merge to main, no broadcast to a public network, no scope
change. Decoder language: Solidity and Foundry tooling; no front-end framework is chosen here.

### Amendments applied (builder, 4 Dec)

| # | Amendment | Where |
| --- | --- | --- |
| A1 | Three expectation types (authorized success, Roles rejection, downstream rejection); every result names the enforcement layer | Classification rules, 5.3 |
| A2 | Criterion 17 raises `minHopPriceX36` only, `amountOutMin` unchanged; requires `V3TooLittleReceivedPerHop` with decoded arguments; minimum output is a separate control | 5.4 |
| A3 | A generic rejection is attributed to a field only with validated differential evidence, checked by the classifier itself; otherwise inconclusive | Differential evidence, 5.3 |
| A4 | Local-only safeguards live in the launcher: loopback endpoint, confirmed anvil instance, upstream RPC kept separate, throwaway development accounts only | 5.5 |
| A5 | Extended evidence record; `eth_call` shown to leave balances, allowances and nonces unchanged; state-changing scenarios labelled separately | Evidence record, 5.4, 5.5 |
| A6 | Structured JSON-RPC responses, validated ABI decoding that never reverts, raw bytes kept, outer and inner errors kept apart | 5.3, 5.5, 5.6 |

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

Every control declares one **expectation**:

- **AuthorizedSuccess**: Roles allows the call and it executes.
- **RolesRejection(status)**: Roles rejects it with `ConditionViolation(status, …)`, or, for
  membership and module-access controls only, `NoMembership()` or `NotAuthorized(address)`.
- **DownstreamRejection(selector)**: Roles allows it, and the target rejects it with one specific
  error (for example the router's `V3TooLittleReceivedPerHop`).

Every result names the **enforcement layer** that produced it: `roles`, `downstream` (router, token
or Permit2, after Roles allowed the call), `none` (the call executed) or `unknown`.

| Actual result | AuthorizedSuccess | RolesRejection(S) | DownstreamRejection(E) |
| --- | --- | --- | --- |
| Call executed (`success` and inner `success`) | **authorized action succeeded** (layer none) | **unexpected success** | **unexpected success** |
| Outer revert, exactly the expected Roles error, differential evidence valid where required | inconclusive | **expected rejection** (layer roles) | inconclusive |
| Roles allowed it; inner revert data is exactly the expected error E (directly, or inside one `ExecutionFailed` wrapper) | inconclusive | inconclusive | **expected rejection** (layer downstream) |
| A different decoded error, at either layer | inconclusive (cause named) | inconclusive (cause named) | inconclusive (cause named) |
| Unknown, empty, truncated or malformed data; `ModuleTransactionFailed()`; `Panic`; RPC error, timeout, wrong chain, missing block, malformed response | inconclusive (cause not established) | inconclusive | inconclusive |

Rules that hold for every row:

- "Expected rejection" always states the layer. A Roles rejection is never inferred from "it
  reverted", and a downstream failure is never counted as a permission rejection.
- **Outer and inner errors are kept apart.** An outer revert of the Roles call is where Roles
  errors appear. Inner data returned as `(false, data)` is downstream. A Roles selector inside
  inner data, or a router selector as an outer revert, does not match its expectation.
- A selector match is a **decoded signature**, not proof of which contract raised it. The layer
  comes from where the data appeared (outer or inner), and the record says so.
- The decoder checks length and offsets before reading, and never reverts on malformed data: it
  returns "inconclusive, malformed data". The raw bytes are always kept in the record.
- An inconclusive positive control (for example the authorized swap rejected by Roles) is shown
  with its decoded cause. It is never a pass.

### Differential evidence (A3)

`ConditionViolation(ParameterNotAllowed, 0)` and similar statuses carry no field index. Such a
rejection is attributed to a field only when the classifier itself has checked, from the data it
is given (not from a flag set by the caller):

1. a **baseline record** exists whose outcome is "authorized action succeeded";
2. baseline and control have the same chain ID, simulation block and block hash (the same state),
   caller, Roles address, role key, target, value and operation;
3. the two calldatas have the supported swap layout and the same length, and differ **only** in
   the one field the control declares (a field the classifier defines, not a free byte range;
   5.8), and they do differ there.

If any check fails, the outcome is inconclusive with the failed check as the cause. A control that
changes state instead of calldata (the unrelated-failure scenario) cannot use this evidence and is
recorded as a separate scenario with its own state description.

### Evidence record (A5)

One JSON object per simulation:

```json
{
  "controlId": "recipient-agent",
  "baselineId": "positive",
  "source": "local-fork",
  "scenario": "fixture",
  "chainId": 8453,
  "forkBlock": 65890000,
  "simulationBlock": 65890012,
  "blockHash": "0x…",
  "safe": "0x…", "roles": "0x…", "roleKey": "0x…",
  "caller": "0x…", "target": "0x…", "calldata": "0x…",
  "expected": "RolesRejection(ParameterNotAllowed)",
  "rawResult": "0x…",
  "decoded": { "layer": "outer", "error": "ConditionViolation", "status": 7, "info": "0x00…" },
  "enforcementLayer": "roles",
  "outcome": "expected rejection",
  "cause": "…"
}
```

`forkBlock` is the public Base block the fork starts from. `simulationBlock` and `blockHash`
identify a block that exists **only on the local fork** (the fixture is deployed there); the record
says `source: "local-fork"` so it is never read as a public Base block.

## Subtasks

Each subtask ends with at least one commit of its own, prefixed `#5.N`. Commands assume
`export PATH=$HOME/.foundry/bin:$PATH` and `BASE_RPC_URL` set; the fork block is the #4 pin
(65,890,000) unless stated otherwise.

### 5.1 Setup: branch and baseline

- Create `task/5-simulation-decoding` from `main` if PR #26 is merged; otherwise from the final
  `task/4-router-spike` head, reconciled with main after the merge (builder decision, 4 Dec).
- **Done when:** the branch exists, contains the #4 fixture, and the 24 #4 tests pass.
- **Verify:** `git log --oneline -3 && forge test` → 24 passed.

### 5.2 Error catalogue

- `src/sim/KnownErrors.sol`: selectors and signatures of the errors in "Findings" (Roles, Modifier,
  Universal Router, Permit2 `AllowanceExpired` / `InsufficientAllowance`, `Error(string)`,
  `Panic(uint256)`), and the Roles `Status` names.
- The upstream source commits are pinned in the file and in the result document (Roles
  `6ccfb2c63f35c661859467fe42c49bf879420edd`, package version 2.1.1; Universal Router
  `3be05ae044039af7610414da0ac36e4944eea566`), with the source file of each error.
- Test: each selector equals `bytes4(keccak256(signature))`; the Status enum order matches
  `IRoles.sol`.
- **Done when:** every listed error has a selector test and a pinned source reference.
- **Verify:** `forge test --match-contract KnownErrors -vv`.

### 5.3 Classifier (offline, no fork)

- `src/sim/Classifier.sol`: a pure library. Inputs: the expectation (one of the three types), the
  raw result (outer success flag and bytes), an infrastructure-failure cause if any, and, where
  attribution needs it, the baseline and control call descriptions and the declared diff ranges.
  Output: outcome, enforcement layer, cause, decoded error (name, layer where it appeared,
  arguments), with the raw bytes untouched.
- Unit tests with synthetic data for **every cell** of the classification table, the three
  differential checks (missing baseline, differing caller / role / target / block hash, a change
  outside the declared range, no change inside it, differing length), and malformed input: empty
  data, 1 to 3 bytes, a known selector with truncated or oversized arguments, bad offsets in the
  `(bool, bytes)` return and in `ExecutionFailed`, an unknown selector, an out-of-range Status, a
  Roles selector in inner data, a router selector as outer revert. None may revert, and none may
  give "expected rejection" or "authorized action succeeded". One fuzz test feeds random bytes.
- **Done when:** all of the above pass.
- **Verify:** `forge test --match-contract Classifier -vv`.

### 5.4 Fork: permission rejection versus downstream failure

On the #4 fixture, from one starting state, call `execTransactionWithRoleReturnData(...,
shouldRevert = false)` as the agent and classify:

| Control | Scenario and change | Expectation | Required result |
| --- | --- | --- | --- |
| Positive | fixture; none | AuthorizedSuccess | authorized action succeeded |
| Recipient | fixture; calldata differs from the positive control only in the recipient word | RolesRejection(ParameterNotAllowed) | expected rejection, layer roles, differential evidence valid |
| Per-hop price floor (criterion 17) | fixture; only `minHopPriceX36[0]` raised above the price achievable at this block (taken from the positive control's output), `amountOutMin` unchanged | DownstreamRejection(`V3TooLittleReceivedPerHop`) | expected rejection, layer downstream; decoded `hopIndex` = 0, `minPrice` = the supplied floor, `price` = the achievable price and below `minPrice` |
| Minimum output | fixture; only `amountOutMin` raised above the output, floor unchanged | DownstreamRejection(`V3TooLittleReceived`) | expected rejection, layer downstream. A separate control; it says nothing about the per-hop floor |
| Unrelated failure | **separate scenario** "safe-without-weth": the Safe's WETH balance is 0, calldata identical to the positive control | AuthorizedSuccess | inconclusive, downstream failure decoded or not established; never a permission rejection |

Also on the fork: `shouldRevert = true` turns a downstream failure into
`ModuleTransactionFailed()` (classified inconclusive), which justifies the `ReturnData` choice; and
the per-hop control classified against the *minimum-output* expectation is inconclusive (the two
errors are not interchangeable). Rejected and failed cases leave balances and the Roles allowance
unchanged.

- **Done when:** the five controls and the two extra checks pass.
- **Verify:** `forge test --match-contract Attribution -vvv`.

### 5.5 Read-only simulation from the agent address

- `script/simulate.sh` (the launcher) owns the safety boundary; chain ID 8453 is also real Base and
  protects nothing by itself:
  - it starts its own `anvil` bound to `127.0.0.1` on a fixed port, forking Base at the pinned
    block. `BASE_RPC_URL` (upstream) is passed **only** to anvil. Every other command gets the
    literal loopback URL, never a variable that could hold the upstream URL;
  - before deploying it confirms the instance: `web3_clientVersion` starts with `anvil/`,
    `anvil_nodeInfo` answers, the chain ID is 8453 and the fork block is the pinned block;
  - accounts are anvil's public development accounts (the well-known test mnemonic), unlocked on
    the node, funded only by anvil. The script takes no private key, and stops if `PRIVATE_KEY`,
    `MNEMONIC` or a similar variable is set in its environment;
  - the anvil process is stopped when the script exits.
- `script/DeployFixture.s.sol` deploys the #4 fixture on that local node (owner = development
  account 0, agent = development account 1) and writes the addresses to a file.
- For each control the launcher sends a JSON-RPC `eth_call` with `from` = agent at one block tag
  `B`, and stores the **structured response** (the `result`, or the `error` object with its `data`).
  It does not parse terminal text. A `forge script` then classifies the stored responses with the
  5.3 library and writes the evidence records.
- The launcher reads the block hash, the Safe's WETH and USDC balances, the Roles allowance, the
  Permit2 allowance and the agent and Safe nonces before and after the calls, and fails if any
  differ.
- **Done when:** positive = "authorized action succeeded"; recipient = "expected rejection, layer
  roles"; per-hop floor = "expected rejection, layer downstream"; every record has the same
  `simulationBlock` and `blockHash`, `chainId` 8453 and `source: "local-fork"`; the before/after
  state is identical; the outcomes match 5.4.
- **Verify:** `script/simulate.sh` → `docs/spikes/05-simulation-records.json`;
  `jq '[.[].blockHash] | unique | length' docs/spikes/05-simulation-records.json` → `1`.

### 5.6 Simulator failure modes

- Infrastructure failures become "inconclusive" with a stated cause: RPC unreachable (dead port),
  timeout, wrong chain ID, a block that does not exist, a response that is not valid JSON-RPC, and
  a `result` that is not a valid `(bool, bytes)` encoding. No such record may read "expected
  rejection" or "authorized action succeeded".
- **Done when:** each of the six cases produces an inconclusive record with the right cause.
- **Verify:** `script/simulate.sh --selftest`.

### 5.7 Results, fallback recommendation and mirroring

- `docs/spikes/05-simulation-decoding.md`: what was reproduced, the records, the classification as
  implemented, limits (one pair, demo fixture, local fork only), items passed to #6, #10 and the
  front end, and the test vectors to reuse when the decoder is ported.
- The document states which of two results was reached: **(a) read-only simulation reproduced** the
  fork results, or **(b) it did not**, with the evidence and a fallback *recommendation* (recorded
  fork-test results, cut-order level C, labelled as such). Claude Code does not reduce the product
  scope; the builder decides.
- Tick the subtasks on issue #5 and the Notion task; `AI-USE.md` rows; open a PR from
  `task/5-simulation-decoding` (the builder merges).
- **Done when:** the result document exists, the checklists match the commits, and the PR is open.
- **Verify:** `forge test` (all pass) and a clean re-run of `script/simulate.sh` with identical
  outcomes.

### 5.8 Review fixes (builder's implementation review, 4 Dec)

Added after the review of PR #27; the earlier subtasks stay as completed. Narrow fixes only.

1. A downstream rejection needs the same validated comparison as a Roles one (successful
   baseline, same state, only the declared field changed). The per-hop error is evidence only for
   a changed per-hop floor, and its decoded arguments must describe the call (hop index 0, the
   reported minimum equals the supplied floor, the reported price is below it and not below the
   baseline's floor). The minimum-output error is evidence only for a changed minimum output.
2. `Error(string)` is validated and decoded. Malformed dynamic payloads are "cause not
   established". `Error`, `Panic` and `ExecutionFailed` can never be an expected rejection.
3. The changed field is one of the classifier's own fields (`Field`: recipient, amountOutMin,
   minHopPriceX36[0]) with positions defined in `SwapLayout`; free byte ranges are gone, and both
   calldatas must have the supported swap layout. A test shows a broader change cannot be
   attributed to the recipient.
4. JSON-RPC replies must answer request id 1 and contain exactly one of `result` and `error`;
   anything else is inconclusive. Records carry `chainId` (the chain the simulation was meant
   for) and `observedChainId` (what the responding node reported; 0 when none was observed).
5. Permit2's error signatures are pinned to their upstream source.
6. Sanitized clean-build test output, the tested commit, and the simulation and self-test output
   are saved in `docs/spikes/05-testrun.txt`.

- **Done when:** the fixes have tests, the whole suite and both simulator commands pass from
  clean, and the evidence file names the tested commit.
- **Verify:** `forge clean && forge test && script/simulate.sh && script/simulate.sh --selftest`.

### 5.9 Cleanup pass (builder request, 4 Dec)

Quality-only changes to the #4 and #5 code: one swap calldata builder with its layout, one
parameters library, named Roles statuses, derived `expected` text, no local-fork state in forge's
RPC cache. No behaviour change.

- **Done when:** the same tests and simulator outcomes as 5.8, re-recorded for the new commit.
- **Verify:** `forge clean && forge test && script/simulate.sh && script/simulate.sh --selftest`.

## Estimate

About 3 to 3.5 working hours: 5.1 to 5.3 about 1 h, 5.4 about 45 min, 5.5 and 5.6 about 1 h,
5.7 about 30 min. The feedback session is Fri 4 Dec 19:00; 5.1 to 5.4 can be ready before it.

## Risks

- **The cause of a failing command may arrive wrapped** (`ExecutionFailed`) or re-encoded by the
  Safe. 5.4 confirms the actual shape; the classifier handles one level of wrapping, and anything
  deeper is inconclusive.
- **anvil's error shape** for a reverted `eth_call` (`error.data`) is read as structured JSON; the
  anvil version (1.5.1-stable) is recorded with the results.
- **anvil fork block versus fixture block:** the fixture is deployed after the pinned block, so the
  simulation block `B` is later than 65,890,000. The records state `B`, and every simulation uses it.
- **Price-floor control** depends on the pool price at the pinned block; the test computes the
  bound from a quote at that block rather than hard-coding it.

## Builder decisions (4 Dec)

1. Push permission: `task/5-simulation-decoding`.
2. Base branch: main after PR #26 is merged; if that is delayed, the final #4 head, reconciled
   after the merge.
3. Decoder: Solidity and Foundry tooling for this spike. When it is ported later, the same test
   vectors establish equivalent behaviour. No front-end framework is chosen here.
4. If simulation fails, record the evidence and a fallback recommendation; no automatic scope
   reduction.
5. After #5: #6's security tests first; the Zodiac/UniClaw competitive validation before the
   Phase 1 gate closes.
