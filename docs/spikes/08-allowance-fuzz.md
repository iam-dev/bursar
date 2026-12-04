# #8 result: cumulative allowance, refills, failed executions, cross-role isolation

Fri 4 December 2026, Claude Code, branch `task/8-allowance-fuzz`. Spec:
[docs/specs/08-allowance-fuzz.md](../specs/08-allowance-fuzz.md) (plan as approved, plus an "As
built" table). Mechanics in plain words:
[docs/presets/allowance-mechanics.md](../presets/allowance-mechanics.md).

## Outcome

**No allowance violation was found.** In every deterministic case and in every step of every
sampled sequence, the input that left the Safe stayed within the credit the owner had set, and
three independent accounts agreed: a reference model, a closed-form bound, and the Safe's WETH
balance.

All nine statements about the mechanics that the spec took from the Roles source held when
tested; none had to be corrected. Three behaviours were observed and pinned that the "done when"
does not name (zero amount, refill overflow, timestamp overflow); see "Observed" below.

**206 tests pass** on a fork of Base at block 65,890,000: the 147 from #4 to #7, unedited, plus 59
for #8. Output with the tested commit, seed and outcome counts: [08-testrun.txt](08-testrun.txt).
Nothing under `src/` or `script/` changes on this branch; the production preset stays one-off.
Nothing was broadcast to a public chain.

This is fork-test evidence about Roles behaviour under a described configuration. **It is not a
configuration match on a deployed role and not an overall role verification.** Fuzzing is evidence
over sampled inputs, not a proof. Issue #8 and the Notion task are closed by the builder, not
here.

## Reproduce

```bash
git checkout task/8-allowance-fuzz
git submodule update --init
export BASE_RPC_URL=<Base mainnet RPC URL>
forge fmt --check && forge clean && \
  ALLOWANCE_TALLY_FILE=sim-out/08-tally.csv FOUNDRY_FUZZ_SEED=0x8a11 FOUNDRY_FUZZ_RUNS=256 forge test
```

Seed `0x8a11`, 256 runs per fuzz test, 12 steps per sequence, fork block 65,890,000. The tally
file is optional (one line per fuzz run; `sim-out/` is not committed). CI runs `forge test` with
its default seed on every push to the branch.

## "Done when", clause by clause

| Clause (Notion, issue #8) | Evidence |
| --- | --- |
| Sequential spending cannot exceed the configured allowance | `testFuzz_sequenceNeverExceedsCredit`, `testFuzz_sequenceWithOwnerRefills`, `test_scriptedSixtyStepSequence`; `test_exactlyAtAllowance_thenOneWei`, `test_oneWeiOver`, `test_periodZeroIsLifetime`, `test_repeatedExecutionsAtTheSameTimestamp` |
| ... including after a refill | `test_oneSecondBeforeRefill`, `test_atRefillMoment`, `test_oneSecondAfterRefill`, `test_refillGridDoesNotRestartAtSpend`, `test_severalIntervalsAtOnce_cappedAtMaxRefill`, `test_refillIsCutAtTheCap`, `test_partialSpendThenOwnerReset`; the warps and owner resets inside the sequence tests |
| ... and after a failed execution | `test_failedExecutionConsumesNothing`, `test_failedExecutionAfterRefillMomentStoresTheAccrual`, `test_shouldRevertTrueRevertsEverything`, `test_rejectedCallStoresNothing`, `test_failThenSucceedRepeated`; forced failures inside the sequence tests (535 in the recorded run) |
| The refill mechanics are described accurately | `docs/presets/allowance-mechanics.md`; the worked example in it is `test_workedExample` |
| Distinguishes allowance per refill period from lifetime spending (issue, 3 Dec) | `test_moreThanOneRefillAmountSpentWithinOnePeriod`, `test_lifetimeExceedsOnePeriod`, `test_refillZeroGivesNoContinuingCredit`, `test_balanceAboveMaxRefillNeitherRefillsNorShrinks`; the "four quantities" table in the document |
| Boundaries: exactly at, one unit over, at the refill moment (issue, 3 Dec) | the three tests of those names above; exact probes in the sequence tests (1,175 executed, each followed by one wei more, rejected) |
| Cross-role isolation (item 15, added 4 Dec) | `CrossRoleIsolationTest`, twelve tests, both directions, exact error bytes naming the right key |

## The three accounts and how they are kept independent

| Account | Built from | Where |
| --- | --- | --- |
| Reference model | the rules as read from the source, applied one refill moment at a time (Roles multiplies elapsed periods lazily) | `test/utils/AllowanceModel.sol`, 12 hand-computed tests without a fork |
| Closed-form bound | only what the owner sent, the clock and token balances: `balance set + refill × whole periods since the owner call`, restarted at each owner call from the new balance alone; and one swap at most the larger of cap and set balance | `_checkBound` and `_send` in `test/AllowanceSequenceFuzz.t.sol` |
| Token movements | the Safe's WETH balance before and after each call; the total reconciled after every step | `_send`, `_afterStep` |

Every spend is one of three outcomes, never merged: rejected by Roles (the exact
`AllowanceExceeded` bytes; any other outer revert fails the test), allowed and executed, allowed
but failed downstream. A downstream failure is never counted as enforcement: inside the viable
range (1e12 wei to 1 WETH) an allowed swap must execute; outside it, an exact-allowance probe
asserts only that Roles did not reject it, and the two cases are counted separately. A forced
failure must decode as the router's `V3TooLittleReceived`, with no balance or approval changed.

## Execution conditions (builder, 4 December)

| Condition | Where it is met |
| --- | --- |
| X1 Wording: four quantities, zero refill, resets replace | the "Four quantities" section of the mechanics document; `test_refillZeroGivesNoContinuingCredit`, `test_partialSpendThenOwnerReset` (a reset to a lower balance) |
| X2 Roles acceptance versus swap viability; zero, dust, beyond the viable range | three outcomes as above; `_probe` (zero: no exact probe; viable: must execute; otherwise: must not be rejected), counted separately in the run record; `test_zeroAmountAtRefillMomentIsObserved`, `test_zeroAmountWithNothingToSpend` |
| X3 Keep all-rejection sequences; non-vacuous coverage by construction | no `vm.assume` in the branch; the owner-reset fuzz starts with a constructed reset and spend; the scripted sequence asserts minimum counts per outcome; counts of the recorded run in `08-testrun.txt` |
| X4 Shared approvals and funds cover both roles | `test_secondPresetOverwritesTheSharedApprovals`, `test_sharedResourcesCoverBothRoles` |
| X5 Item 15 record reconciled | `docs/decisions.md`, entry "item 15 (cross-role isolation) goes into #8": refers to commit `02d8e26` on `claude/peaceful-hawking-hd80oq`; that branch's other commits are not copied |
| Preserve #7 tests, preset one-off, nothing under `src/` | `git diff origin/main...HEAD --stat` lists only `docs/` and `test/`; no existing test file is edited |

## Observed (not in the "done when"; pinned as tests)

- **Zero amount** is allowed by Roles in any state, fails in the pool, and stores due refills.
- **Refill overflow** (`refill × elapsed periods` above 128 bits) and **timestamp overflow**
  (`timestamp + period` above 64 bits) make calls revert with an arithmetic panic: the agent is
  locked out until the owner resets. No input moves. Neither is an `AllowanceExceeded` rejection,
  so Bursar must not report it as an expected rejection, and an inspector must not report such a
  record's balance as spendable. **For #10.**
- **The stored record is stale between uses.** The spendable amount at a block has to be computed
  from the five fields and the block time. **For #10.**
- **Roles reports one violation.** An exhausted role called with the wrong path reports
  `AllowanceExceeded`. Controls that test the path need allowance left.
- **Amounts above 128 bits** are rejected (no truncation), including the router's `2**255` value.
- **Approvals are per Safe and token, not per role.** A second preset on the same input token
  overwrites them.

## Whole-branch review

One fresh agent reviewed the branch with the code and the Roles source, told to concentrate on
whether the model, the bound and the token movements agree. It found **no allowance violation and
no wrong assertion**, and confirmed by mutation that a broken model or a tightened bound fails
the tests. Its findings were about coverage and wording:

| Finding | Action |
| --- | --- |
| F1 About 40% of runs of the first fuzz test never executed a swap: fuzzed integers skew small, so most configurations were dust | fixed: inputs are spread over their ranges by a hash, one in eight stays small. Runs with no executed swap: 7 of 256 (before: about 100) |
| F2 Tallies not visible for fuzz runs; exact probes not split by outcome | fixed: probes split into executed and accepted-only; optional tally file, totals in `08-testrun.txt` |
| F3 The model is wrong where Roles' checked arithmetic overflows (`timestamp + period`) | fixed: `test_timestampPlusPeriodOverflowIsObserved`; the model's domain stated in its header and in the document |
| F4 The scripted test did not assert every outcome | fixed: minimums for exact sends and executed probes; no unforced downstream failure |
| F5 A failed execution in the sequence tests was not attributed and only WETH was compared | fixed: `V3TooLittleReceived` decoded for forced failures; full state compared |
| F6 Amounts of 2**128 and above practically unsampled | fixed: `test_amountsAbove128BitsAreRejected`; one in four "far above" amounts in the sequences |
| F7 Two assertions in the cross-role fuzz could not fail | removed, with a comment |
| F8 The bound ignored the cap | fixed: per-swap check against the larger of cap and set balance, without the model |
| F9 Document overclaims (worked example untested, "whatever the allowance", "every call", owner-only reason) | fixed: tests added or the sentence narrowed |
| The sequences never pass an explicit grid start | **not changed**: past and future starts are in two deterministic tests; listed as a limit |

Mutation checks after the fixes: making the model cut a balance above the cap fails both fuzz
tests and one model test (the scripted sequence never has a balance above its cap and passes);
the reviewer's own mutations (refill one second late, failure stores nothing, grid restarts at a
spend, no cap, bound one period tighter, the two allowance keys made equal) all failed tests.

## Builder's implementation review (4 December, after the pull request)

Accepted in principle; no further allowance testing for the hackathon. Four non-blocking
observations (probe viability evaluated after the call, no immediate three-way check after an
owner reset, cross-role fuzz amounts lean small, zero-input and lock-out statements hold for the
tested conditions only), the requirements carried to #10 and the pending `FEEDBACK.md` update are
recorded in [docs/decisions.md](../decisions.md), entry "#8 accepted in principle". No test was
changed after that review.

## Limits

- One input token (WETH), one router version, single hop, one fork block with warped time, one
  allowance key per role used by one condition.
- Sampled configurations: balance up to 0.05 WETH, refill up to 0.02 WETH, cap none or up to
  0.1 WETH, period none or 60 seconds to one day, twelve steps; the grid start is always the time
  of the owner call in the sequences.
- Two roles on one agent is a test configuration, not a supported one.
- The model is a second implementation of the rules as read from the source. Agreement does not
  establish that the deployed code was compiled from that source (issue #37).
- Periodic refill is Roles behaviour an owner can configure; the Bursar preset does not set it.
