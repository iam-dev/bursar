# #8 Fuzz test: cumulative allowance (spec and implementation plan)

Fri 4 December 2026, drafted by Claude Code. **Status: approved by the builder on 4 December (about 22:40) with five
amendments (section "Review amendments") and five execution conditions (section "Execution
conditions").** Where an earlier section and an amendment differ, the amendment holds. Issue: [#8](https://github.com/iam-dev/bursar/issues/8). Branch:
`task/8-allowance-fuzz` (push allowed by the builder on 4 December).

**Goal:** show by test that sequential spending through the agent role cannot exceed the Roles
allowance, including after a refill and after a failed execution, and describe the refill
mechanics accurately.

**Architecture:** tests and one document; no change under `src/`. The tests drive the deployed
Roles v2.1.1 mastercopy on the pinned Base fork through the #7 preset, with a periodic allowance
the owner sets by `setAllowance`. Expectations come from two sources that do not share code with
Roles: hand-computed literals for the boundary cases, and a small reference model plus a
closed-form bound for the fuzzed sequences.

**Tech stack:** Foundry (forge 1.5.1), Solidity 0.8.28, Base fork at block 65,890,000.

## "Done when" (Notion, issue #8)

> Fuzz test shows sequential spending cannot exceed the configured allowance, including after a
> refill and after a failed execution; the refill mechanics are described accurately.

Additional criterion on the issue (3 December): distinguishes cumulative allowance per refill
period from lifetime spending, and tests the boundary conditions (exactly at the allowance, one
unit over, at the refill moment).

## Not in scope

- No change to the preset. Its allowance stays one-off (`period = 0`); a periodic allowance is
  something an owner may set, tested here as Roles behaviour, not added to `ownerCalls`.
- No new pair, router version or inspector logic (#10 reads allowance settings; this task only
  documents what they mean).
- No deployment and no public-chain transaction.

## What the source says (to be confirmed by the tests, not assumed)

Read at `gnosisguild/zodiac-modifier-roles@6ccfb2c`: `AllowanceTracker.sol` lines 20 to 111,
`PermissionBuilder.sol` lines 158 to 177, `Roles.sol` lines 116 to 204. As with #7, source-to-
bytecode equivalence is not established (issue #37); every statement below gets a test against the
deployed code, and a statement that fails its test is corrected in the document, not in the test.

An allowance is `(refill, maxRefill, period, balance, timestamp)`.

1. `setAllowance` stores `maxRefill = 0` as `type(uint128).max` and `timestamp = 0` as the block
   time. It replaces the whole record.
2. `period = 0`: no refill, ever. The balance is a one-off budget.
3. Before `timestamp + period`: no refill.
4. From `timestamp + period`: `n = floor((now - timestamp) / period)` whole intervals have passed.
   If `balance < maxRefill`, the balance becomes `min(balance + refill × n, maxRefill)`. If
   `balance >= maxRefill`, it is left as it is (no refill, and no reduction to the cap).
5. The stored `timestamp` moves forward by `n × period`: refill moments stay on the grid
   `timestamp₀ + k × period`. They do not restart from the time of a spend.
6. Accrual is computed when a call uses the allowance. It is written to storage only then.
7. A call whose amount exceeds the accrued balance is rejected by Roles
   (`ConditionViolation(AllowanceExceeded, key)`); the whole call reverts and storage is unchanged.
8. A call Roles allows whose inner execution fails (`shouldRevert = false`): the accrued balance
   and the advanced timestamp are stored, the consumption is not. With `shouldRevert = true` the
   call reverts with `ModuleTransactionFailed` and storage is unchanged.
9. **Per period versus lifetime.** With `period > 0` the allowance does not bound lifetime
   spending. Without an owner action, total spending by time `t` is at most
   `balance₀ + refill × floor((t − timestamp₀) / period)`, and no single call can exceed
   `max(balance₀, maxRefill)`. Only `period = 0` gives a lifetime bound (`balance₀`).

## Review amendments (builder, 4 December)

The builder reviewed the summary of this spec with another AI tool (which could not read the
file: the branch was not yet pushed) and approved the approach with five amendments.

**A. Cross-role isolation ("item 15").** The builder states this regression was agreed to move
from #7 to #8. It is not recorded anywhere in the repository, so the requirement is taken from the
builder's review as written. New subtask 8.5. Two roles held by the same agent on one Roles
module, each built with `U.ownerCalls` from its own parameters; nothing under `src/` changes:

| | Role A | Role B |
| --- | --- | --- |
| Role key | the demonstration key | `keccak256("bursar.test.role-b")` |
| Allowance key | the demonstration key | `keccak256("bursar.test.role-b.WETH")` |
| Path | WETH, fee 500, USDC | WETH, fee 3000, USDC |
| Owner floor | 1,000 USDC per WETH (`1_000e24`) | 500 USDC per WETH (`500e24`), the weaker one |
| Budget | 0.05 WETH | 0.03 WETH |

Both roles spend the same input token, so the two allowances are the only thing that separates
their spending. 8.5 first shows a positive control through each role; if the fee-3000 pool cannot
execute the control at the pinned block, the subtask stops and another existing pool is proposed
to the builder (the rule is "two different paths", not this pool). **This is a test
configuration, not a supported one:** an agent with two roles violates precondition 3 of the
preset, and #10 reports it as not verified. The tests show what Roles enforces between roles; they
add no supported trading functionality.

**B. Independent model; stored versus effective.** The reference model no longer mirrors the
lazy computation in `AllowanceTracker`. It is an **eager tick model**: time is a grid
`timestamp₀ + k × period`; at every grid moment, if the balance is below the cap, it becomes
`min(balance + refill, cap)`; a successful spend subtracts at once; nothing else changes it. No
division, no elapsed-interval multiplication, no stored timestamp. Two separate predictions are
asserted:

- **Effective allowance** at time `t` (what can be spent now): the model's balance after all grid
  moments up to `t`. Probed by behaviour: a spend of exactly that amount passes and one wei more
  is rejected (there is no view for it on Roles).
- **Stored record** (`roles.allowances(key)`): the effective balance and the grid moment as of the
  **last call that used the allowance and was not reverted**, because accounting is lazy. Between
  such calls the stored record is stale by design. Predicted by a separate small function
  (`stored`) and compared field by field.

The closed-form bound of statement 9 stays as a third, independent check. Statements 4 to 6 are
reworded in the mechanics document in these terms.

**C. Deterministic refill boundaries.** Added to 8.2 and 8.3 so none depends on random
generation: one second before, exactly at and **one second after** the refill moment; several
elapsed periods with the cap; **repeated executions at the same timestamp** (three spends in one
second at a refill moment: one credit only); a downstream failure immediately after a refill
becomes available, then a spend in the same second; **partial spending followed by an owner
reset** (`setAllowance` replaces the record: the unspent remainder is not added to the new
balance, and the grid restarts at the new timestamp); **the agent cannot change its own
allowance** (direct `setAllowance` from the agent, and `setAllowance` through its role, both
rejected with the record unchanged).

**D. Four quantities, not one.** The mechanics document and the result document distinguish:

| Quantity | Meaning |
| --- | --- |
| One-off budget (`period = 0`) | most cumulative input until the owner acts again |
| Periodic refill amount (`refill` per `period`) | what is added at each grid moment while the balance is below the cap. **Not a cap on spending within a period** |
| Maximum accumulated balance (`maxRefill`) | the level refills stop at. The most a single moment can offer is the larger of this and a balance the owner set above it. `maxRefill = 0` is stored as "no cap" |
| Lifetime spending | unbounded with a periodic allowance (grows with elapsed periods), and raised by every owner reset |

A reader of Bursar's output gets these as separate facts. The earlier sentence "reported as an
amount per period" is withdrawn: unused allowance accumulates up to the cap, so more than one
refill amount can be spent within one period. 8.2 gains
`test_moreThanOneRefillAmountSpentWithinOnePeriod`.

**E. Reproducible fuzz evidence.** The recorded run is made with a fixed seed and stated run count
through environment variables (`FOUNDRY_FUZZ_SEED`, `FOUNDRY_FUZZ_RUNS=256`); `foundry.toml` is
not changed, so CI keeps sampling with fresh seeds. The header of `08-testrun.txt` and the result
document record seed, runs, sequence depth (twelve steps), fork block and tested commit. Because
twelve steps is short, 8.4 adds one deterministic long sequence,
`test_scriptedSixtyStepSequence` (sixty steps over thirty days with exhaustion, refills, failures
and one owner reset), checked against the same model and bound.

## Execution conditions (builder, approval of the amended spec, 4 December)

The builder read the pushed spec with another AI tool and approved it: proceed through 8.1 to
8.7 without another approval round; stop for any demonstrated allowance violation or blocked
mandatory criterion; return with evidence and a pull request. No merge and no public-chain
broadcast. Conditions for the implementation:

- **X1 Wording.** The sentence in 8.6 about "an amount per period" is removed (done above).
  `refill = 0` with `period > 0` gives no continuing credit. An owner reset **replaces** the
  remaining balance; it does not necessarily increase it. The closed-form bound restarts at each
  owner call from the new balance and never adds the previous unspent balance.
- **X2 Permission acceptance versus swap execution.** Every spend has one of three outcomes, kept
  apart: *rejected by Roles* (the exact `AllowanceExceeded` bytes, nothing changed), *allowed and
  executed*, *allowed but failed downstream*. The allowance boundary is a statement about the
  first versus the other two. Exact-boundary probes are sent with the exact amount, never clamped:
  for an effective allowance of zero the exact probe is skipped and counted as "not applicable"
  (a zero amount tests nothing about the allowance) and only the one-wei-over probe runs; for
  dust or amounts beyond the viable swap range the probe asserts Roles acceptance only, and the
  test logs how many probes ended in each outcome. Inside the viable range (`1e12` wei to 1 WETH,
  covered by Safe funds and approvals) an allowed swap must execute; a downstream failure there
  fails the test.
- **X3 No discarded sequences.** The `vm.assume` on "no successful spend" is dropped; all-rejection
  sequences stay. Non-vacuity comes from the deterministic tests, the scripted sixty-step
  sequence (which asserts a minimum count of every outcome) and a constructed fuzz whose first two
  steps are an owner set with a spendable balance and a spend within it.
- **X4 Shared resources in the cross-role fixture.** Applying the second preset overwrites the
  Safe's ERC-20 and Permit2 approvals with the second budget. The fixture raises funds and both
  approvals afterwards, and `test_sharedResourcesCoverBothRoles` asserts each is at least the sum
  of both budgets before any isolation test; `test_secondPresetOverwritesTheSharedApprovals`
  records the overwrite itself.
- **X5 Item 15 record.** The decision is recorded in `docs/decisions.md` on branch
  `claude/peaceful-hawking-hd80oq` (commit `02d8e26`, "Phase 1 security-gate checklist reconciled;
  items 15 and 16"), which left the home open. This branch records only that the builder confirmed
  #8 as the home and points to that commit; it does not copy that branch's commits.

## Approaches

1. **Sequence fuzz in one test function against a reference model (chosen; model changed by
   amendment B).** A fuzz input
   decodes into up to twelve steps (spend, forced failure, time warp, owner action). After every
   step the on-chain record must equal the model and total spending must respect the closed-form
   bound. One seed reproduces a counterexample; no handler contract; runs in the normal `forge
   test` and in CI unchanged.
2. Foundry invariant testing with a handler. Same coverage in principle, but call sequences on a
   fork are slower, shrinking is weaker and a failure is harder to replay. Rejected.
3. Fixed boundary tests only. Cheapest, but it is not a fuzz test and misses interleavings.
   Rejected as the only evidence; kept as the first layer (E3 of #7 applies here too).

## Global constraints

- Expectations are independent of Roles: literals computed by hand in the boundary tests; in the
  sequence tests a model written from the nine statements above plus the closed-form bound of
  statement 9, which uses none of the model's step logic.
- Every spend is the #7 permitted swap sent by the agent with
  `execTransactionWithRoleReturnData(..., shouldRevert = false)`, classified with the #5
  `Classifier` where an outcome is asserted.
- ERC-20 and Permit2 approvals and the Safe's WETH balance are raised (`deal`, owner calls) so the
  Roles allowance is the only cap that binds; the test says so in its state name. Swap amounts
  are between `1e12` wei and 1 WETH so that an allowed swap does not fail for market reasons.
- Fork block 65,890,000. No test file from #4 to #7 is edited. `forge fmt --check` clean.
- Wording rules of CLAUDE.md. Fuzzing is evidence over sampled sequences, not a proof.
- Commits per subtask, prefixed `#8.N:`; `AI-USE.md` row; no public-chain broadcast.

## File structure

| File | Responsibility |
| --- | --- |
| `test/utils/AllowanceModel.sol` (new) | `struct Model`, `accrue`, `spend`, `fail`; pure, written from the statements above |
| `test/AllowanceBoundaries.t.sol` (new) | `AllowanceBase` (state, helpers) and `AllowanceBoundariesTest`: literal boundary cases |
| `test/AllowanceSequenceFuzz.t.sol` (new) | `AllowanceSequenceFuzzTest`: the two sequence fuzz tests and the scripted long sequence |
| `test/CrossRoleIsolation.t.sol` (new) | `CrossRoleIsolationTest`: two roles, one agent (amendment A) |
| `docs/presets/allowance-mechanics.md` (new) | the mechanics in plain words, each statement with its test |
| `docs/spikes/08-allowance-fuzz.md`, `08-testrun.txt` (new) | result, clause by clause; saved run with the tested commit |

## Interfaces

```solidity
// test/utils/AllowanceModel.sol
library AllowanceModel {
    // Amendment B: eager tick model. `grid0` is the first grid moment (the owner's timestamp);
    // `ticked` counts grid moments already applied; `cap` is maxRefill with 0 normalised to max.
    struct Model { uint128 refill; uint128 cap; uint64 period; uint64 grid0; uint128 balance; uint64 ticked;
                   uint128 touchBalance; uint64 touchMoment; }
    function set(uint128 balance, uint128 maxRefill, uint128 refill, uint64 period, uint64 timestamp, uint64 nowTs)
        internal pure returns (Model memory);                        // owner call; also the reset
    function advance(Model memory m, uint64 nowTs) internal pure returns (Model memory);
        // applies each grid moment <= nowTs one at a time: if balance < cap, balance = min(balance + refill, cap)
    function effective(Model memory m, uint64 nowTs) internal pure returns (uint128);
    function spend(Model memory m, uint64 nowTs, uint128 amount) internal pure returns (Model memory, bool allowed);
        // allowed iff amount <= effective; on success subtracts and records the touch
    function fail(Model memory m, uint64 nowTs) internal pure returns (Model memory);
        // allowed call whose execution failed (shouldRevert = false): balance unchanged, touch recorded
    function stored(Model memory m) internal pure returns (uint128 balance, uint64 timestamp);
        // (touchBalance, touchMoment): what roles.allowances(key) must show
}

// test/AllowanceBoundaries.t.sol
abstract contract AllowanceBase is ParameterControlBase, PresetLiterals {
    uint256 internal constant SAFE_FUNDS = 100 ether;      // Safe WETH and both approvals
    function _setAllowance(uint128 balance, uint128 maxRefill, uint128 refill, uint64 period, uint64 timestamp) internal; // owner call
    function _stored() internal view returns (AllowanceModel.Model memory);   // roles.allowances(L_ALLOWANCE_KEY)
    function _spend(uint256 amountIn) internal returns (RawResult memory);     // permitted swap, amountOutMin = 1
    function _spendFailing(uint256 amountIn) internal returns (RawResult memory); // amountOutMin = 2**255: allowed by Roles, fails in the router
    function _assertSpent(uint256 amountIn) internal;       // AuthorizedSuccess, Safe WETH down by amountIn
    function _assertExceeded(uint256 amountIn) internal;    // exact ConditionViolation(AllowanceExceeded, key) bytes, state and record unchanged
    function _assertStored(uint128 balance, uint64 timestamp) internal view;
}
```

## Subtasks

Each ends with its own commit. TDD: write the test, run it, see it fail for the stated reason
(for 8.1 the model does not exist; for 8.2 to 8.4 the helper or test does not exist), then make it
pass. A test that contradicts a statement above stops the subtask: the statement is corrected and
the builder is told in the result document.

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 8.0 | Spec and branch | this file approved by the builder; branch `task/8-allowance-fuzz` allowed | builder approval in the session |
| 8.1 | Reference model | `test/utils/AllowanceModel.sol` and `AllowanceModelTest` in `test/AllowanceBoundaries.t.sol` with hand-computed cases, no fork needed: (eager tick model, amendment B) `test_model_set_normalises` (maxRefill 0 → no cap, timestamp 0 → now); `test_model_periodZeroNeverRefills`; `test_model_beforeFirstGridMoment` (now = grid0 + period − 1: effective 1); `test_model_atFirstGridMoment` (balance 1, refill 10, period 100, now = grid0 + 100 → effective 11); `test_model_threeMomentsAndRemainder` (now = grid0 + 350 → effective 31); `test_model_capStopsRefills` (cap 25 → 25); `test_model_aboveCapUntouched` (balance 40, cap 25 → 40); `test_model_storedIsStaleUntilTouched` (after a warp with no call, `stored` is the old pair while `effective` has grown; after `spend` or `fail` they agree); `test_model_resetReplacesEverything` | `forge test --match-contract AllowanceModelTest` |
| 8.2 | Boundaries on the deployed Roles | `AllowanceBoundariesTest`, allowance `(balance 0.03, maxRefill 0.05, refill 0.02, period 1 days)` in WETH unless stated: `test_storedRecordEqualsLiterals`; `test_exactlyAtAllowance_thenOneWei` (0.03 passes, then 1 wei is exceeded); `test_oneWeiOver` (0.03 + 1 exceeded, record unchanged); `test_oneSecondBeforeRefill` (after spending 0.03: at ts + 1 days − 1, 1e12 wei is exceeded); `test_atRefillMoment` (at ts + 1 days: 0.02 passes, 0.02 + 1 beforehand is exceeded; stored timestamp = ts + 1 days); `test_oneSecondAfterRefill` (at ts + 1 days + 1: same credit, stored timestamp still ts + 1 days); `test_repeatedExecutionsAtTheSameTimestamp` (three spends in one second at a refill moment: one credit); `test_storedRecordIsStaleUntilUsed` (after a warp across two refill moments with no call, `allowances()` still shows the old balance and timestamp while a spend of the grown amount passes); `test_partialSpendThenOwnerReset` (spend 0.01 of 0.03, owner sets 0.02 with a new timestamp: effective is 0.02, not 0.04, and the next refill is one period after the new timestamp); `test_agentCannotChangeItsAllowance` (direct call and through the role, record unchanged); `test_moreThanOneRefillAmountSpentWithinOnePeriod` (amendment D); `test_refillGridDoesNotRestartAtSpend` (spend at ts + 1.5 days, next refill is at ts + 2 days, not ts + 2.5 days); `test_severalIntervalsAtOnce_cappedAtMaxRefill` (after 10 days balance 0.05, not 0.23); `test_balanceAboveMaxRefillNeitherRefillsNorShrinks` (owner sets balance 0.08: after 3 days still 0.08); `test_periodZeroIsLifetime` (after 365 days no refill); `test_lifetimeExceedsOnePeriod` (spending 0.02 on each of five days after the first 0.03: total 0.13 > maxRefill 0.05, statement 9) | `forge test --match-contract AllowanceBoundariesTest -vv` |
| 8.3 | Failed and rejected executions | in `AllowanceBoundariesTest`: `test_failedExecutionConsumesNothing` (`_spendFailing(0.01)`: Roles allowed, inner failure decoded as `V3TooLittleReceived`, Safe balances unchanged, stored balance unchanged; then 0.03 still passes and 1 wei more is exceeded: no double credit, no lost credit); `test_failedExecutionAfterRefillMomentStoresTheAccrual` (stored balance = accrued, timestamp advanced, statement 8); `test_shouldRevertTrueRevertsEverything` (`execTransactionWithRole(..., true)` → `ModuleTransactionFailed()`, record unchanged including timestamp); `test_rejectedCallStoresNothing` (exceeded at a refill moment: record unchanged, statement 7); `test_failThenSucceedRepeated` (ten alternations: total spent equals the sum of the successes and never exceeds the credit) | same command |
| 8.4 | Sequence fuzz | `AllowanceSequenceFuzzTest`. `testFuzz_sequenceNeverExceedsCredit(uint128 balance0, uint128 refill, uint128 maxRefill, uint64 period, uint8[12] kinds, uint128[12] amounts, uint32[12] warps)`: configuration bounded to balance0 ≤ 0.05, refill ≤ 0.02, maxRefill 0 or ≤ 0.1 (WETH), period 0 or 60 seconds to 1 day (the tick model walks every grid moment; shorter periods are in the deterministic tests); each step warps 0 to 3 days (with a one-in-four choice of landing exactly on, or one second before, the next refill moment) and then does one of: spend within the accrued balance, spend exactly the accrued balance, spend accrued + 1 wei, spend far above, forced failure. After every step: outcome as the model says (allowed spends succeed and move exactly `amount`; over-spends are the exact `AllowanceExceeded` bytes with nothing changed; failures change no balance); `_stored()` equals the model's `stored` (amendment B) and, every third step, the effective allowance is probed (exact amount passes in a snapshot that is then reverted, one wei more is rejected); total Safe WETH spent ≤ `balance0 + refill × floor((now − ts0) / period)` (statement 9, computed without the model). `testFuzz_sequenceWithOwnerRefills(...)`: the same with a sixth step kind, owner `setAllowance` with fuzzed values; the closed-form bound restarts from each owner call and the totals are summed. Both log how many steps of each kind ran; a run with no successful spend is discarded with `vm.assume` so the bound is exercised. Plus `test_scriptedSixtyStepSequence` (amendment E) | `forge test --match-contract AllowanceSequenceFuzzTest -vv` |
| 8.5 | Cross-role isolation (amendment A) | `test/CrossRoleIsolation.t.sol`, `CrossRoleIsolationTest`, both roles applied by the owner and approvals raised. `test_positiveControlThroughEachRole`; `test_pathOfTheOtherRoleRejected` (B's path through A and A's path through B: `ParameterNotAllowed` at the path node, each with every other field valid for the role used); `test_weakerFloorWithCorrectPathRejected` (A's path with B's floor through A: `ParameterLessThanAllowed` at the floor node; and B's path with a floor one below B's through B); `test_strongerFloorAcceptedByTheWeakerRole` (B's path with A's floor through B passes: the floor is a minimum); `test_spendingConsumesOnlyTheOwnAllowance` (through A: key A falls by the amount, key B's record byte-equal before and after; and the reverse); `test_exhaustingOneRoleLeavesTheOther` (A exhausted: one wei through A is `AllowanceExceeded` with key A in the error; the full 0.03 through B still passes; then the reverse order from a fresh state); `test_roleKeyOfARoleTheAgentLacksRejected` (a third key: `NoMembership`); `testFuzz_crossRoleSequence(uint8[12] roles, uint128[12] amounts)` (interleaved spends: each role's total ≤ its budget, the two totals are independent). Every rejection asserts the exact error bytes and unchanged state including both allowance records | `forge test --match-contract CrossRoleIsolationTest -vv` |
| 8.6 | Mechanics document | `docs/presets/allowance-mechanics.md`: the nine statements as confirmed or corrected, each naming its test; a worked example with the 8.2 numbers; the four quantities of amendment D kept apart (refill amount, effective spendable balance, accumulation cap, lifetime spending), including that `refill = 0` with `period > 0` gives no continuing credit and that an owner reset replaces the remaining balance (it can lower it); how this relates to the preset (one-off; approvals capped at the budget are a second, separate cap, see `test_refillOnPresetStateNeedsTheApprovalsToo`); limits. The preset document links to it | file review; every test name in it exists (`grep`) |
| 8.7 | Result, review, mirroring | `docs/spikes/08-allowance-fuzz.md` maps each "done when" clause and the additional criterion to tests; `08-testrun.txt` from `forge fmt --check && forge clean && forge test` with the tested commit, recorded with the fixed seed and run count of amendment E; one whole-branch review by a fresh agent told to concentrate on the model's correctness and independence, the cumulative bound, cross-role isolation and whether any fuzz assertion can pass vacuously; findings fixed or listed; checklist on issue #8 and the Notion task; `AI-USE.md`; pull request opened. Acceptance and merge are the builder's | the clean command; `script/simulate.sh`; `script/signed-controls.sh` (outcomes unchanged) |

## As built (reconciled at 8.7)

The plan above is left as approved. What was built differs from it in names and file layout only;
no test in the plan was dropped.

| Plan | As built | Why |
| --- | --- | --- |
| `AllowanceModelTest` in `test/AllowanceBoundaries.t.sol` | `test/AllowanceModel.t.sol` | the model tests need no fork; a file of their own keeps that visible |
| `AllowanceBase` in `test/AllowanceBoundaries.t.sol` | `test/utils/AllowanceBase.sol` | shared by three test files |
| `Model` with `grid0` and `ticked` | `Model` with `moment` (the latest refill moment applied), plus `copy` | one field carries the same information |
| `_stored()` returning a `Model` | `_storedFor(key)` returning the five encoded fields, `_assertStored(balance, timestamp)` | records of two keys are compared byte for byte in 8.5 |
| model tests listed in 8.1 | those nine, plus `test_model_refillZeroNeverRefills`, `test_model_spendAboveEffectiveChangesNothing`, `test_model_pastTimestampGrantsElapsedMoments` | |
| 8.2 list | as listed, plus `test_setAllowanceNormalisesZeroCapAndZeroTimestamp`, `test_refillIsCutAtTheCap`, `test_refillZeroGivesNoContinuingCredit` (condition X1), `test_pastTimestampGrantsElapsedIntervals`, `test_futureTimestampDelaysTheFirstRefill` | |
| `test_futureTimestampIsObserved` | `test_futureTimestampDelaysTheFirstRefill` | the behaviour was established, so the name states it |
| 8.3 list | as listed, plus `test_zeroAmountAtRefillMomentIsObserved`, `test_refillOverflowIsObserved` | review focus 1 and 3 |
| 8.4: runs without a successful spend discarded with `vm.assume` | no `vm.assume` anywhere; all-rejection runs are kept, `testFuzz_sequenceWithOwnerRefills` begins with a constructed owner set and spend, and `test_scriptedSixtyStepSequence` asserts that every outcome occurs | condition X3 |
| 8.4: exact probe every third step | as planned, with three cases: effective allowance zero, no exact probe (counted as "not applicable"); inside the viable swap range (1e12 wei to 1 WETH), the exact amount must execute; outside it, the exact amount must not be rejected by Roles, and a downstream failure is not counted as enforcement. One wei more must be rejected in every case | condition X2 |
| `test_exhaustingOneRoleLeavesTheOther` | `test_exhaustingRoleALeavesRoleB`, `test_exhaustingRoleBLeavesRoleA` | one direction per test |
| `test_roleKeyOfARoleTheAgentLacksRejected` | `test_roleKeyTheAgentDoesNotHoldRejected` | |
| 8.5 list | as listed, plus `test_secondPresetOverwritesTheSharedApprovals`, `test_sharedResourcesCoverBothRoles` (condition X4), `test_oneWeiOverEachBudget` | |
| review focus 3: "8.4 excludes zero from its spend steps" | as planned; zero is pinned separately in `test_zeroAmountAtRefillMomentIsObserved` | |

Added after the whole-branch review (8.7; findings and actions in
[the result document](../spikes/08-allowance-fuzz.md)): `test_timestampPlusPeriodOverflowIsObserved`,
`test_amountsAbove128BitsAreRejected`, `test_workedExample`, `test_zeroAmountWithNothingToSpend`;
fuzz inputs spread over their ranges; tallies split and optionally written to a file.

One observation changed an expectation in 8.5: an exhausted role called with the other role's
path is reported by Roles as `AllowanceExceeded`, not `ParameterNotAllowed` (the amount node comes
before the path node). The path tests therefore run with allowance left.

## Review focus

Conditions the "done when" does not name that are most likely to matter; each has its test in the
subtask shown.

1. **Arithmetic overflow in the refill.** `refill × n` is a checked `uint128` multiplication. A
   very large `refill` with many elapsed intervals may make every call that uses the allowance
   revert. Expected: a denial, never extra spending. 8.3 adds
   `test_refillOverflowIsObserved` (refill `type(uint128).max`, period 1, warp 2 seconds),
   asserting only what happens and that no WETH moves; the document records it as observed.
2. **Owner sets a timestamp in the future or the past.** A past timestamp grants several intervals
   at once; a future one delays the first refill (and `now − timestamp` could underflow). 8.2 adds
   `test_pastTimestampGrantsElapsedIntervals` and `test_futureTimestampIsObserved`.
3. **Zero amount.** Already pinned in #7 (`test_amountZero`): allowed by Roles, nothing consumed.
   8.4 excludes zero from its spend steps and says so.
4. **Two swaps in one block at a refill moment.** The refill must be credited once. 8.2's
   `test_atRefillMoment` spends twice without a warp and checks the second against the remainder.
5. **A failed execution exactly at a refill moment followed by a spend in the same second.**
   Covered by `test_failedExecutionAfterRefillMomentStoresTheAccrual` (8.3), which then spends.

## Limits known in advance

- **Approvals are shared.** The Safe's ERC-20 and Permit2 approvals for a token are per Safe, not
  per role. With two roles on one input token, the owner-held approval is a cap they share; only
  the Roles allowances are per role. 8.5 raises the approvals and says so; the mechanics document
  records it.
- One allowance key per role, each used by one condition, WETH input, one router version, a local
  fork at one block with warped time. Shared allowance keys are excluded by precondition 2 of the
  preset and are not tested.
- The sequence tests sample configurations and step orders; they do not enumerate them.
- The model is a second implementation of the rules as read from the source. Agreement between
  model and chain supports the description; it does not establish source-to-bytecode equivalence.
- Nothing here bounds what a swap returns; see the preset document on the price floor.

## Execution

One implementing session (this one), subtasks in order, one fresh whole-branch review in 8.7. No
separate security gate is planned: #8 adds no permission and changes nothing under `src/`. If a
test contradicts statements 1 to 9 in a way that allows spending above the allowance, work stops
and the builder is told before anything else.
