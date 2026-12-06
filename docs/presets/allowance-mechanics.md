# How a Roles allowance works (as tested for #8)

What the allowance of an agent's role allows over time, on Zodiac Roles v2.1.1 as deployed on
Base. The statements below name the tests that show them on a fork at block 65,890,000. The
rules were first read from the source (`gnosisguild/zodiac-modifier-roles@6ccfb2c`,
`AllowanceTracker.sol` lines 20 to 111, `PermissionBuilder.sol` lines 158 to 177, `Roles.sol`
lines 116 to 204) and all nine statements of the spec held when tested; none had to be corrected.

This is evidence from tests on one fork with warped time. It is not a statement about what a swap
returns: the allowance bounds **authorized input**, nothing else. The price floor is in the
[preset document](uniswap-v3-single-hop.md).

## The record

The owner sets an allowance with `setAllowance(key, balance, maxRefill, refill, period,
timestamp)`. It replaces the whole record.

| Field | Meaning |
| --- | --- |
| `balance` | what can be spent now, as of `timestamp` |
| `refill` | amount added at each refill moment |
| `period` | seconds between refill moments; `0` means no refill, ever |
| `maxRefill` | the cap: refills stop when the balance is at or above it. `0` is stored as "no cap" |
| `timestamp` | the start of the refill grid. `0` is stored as the time of the call |

(`test_storedRecordEqualsLiterals`, `test_setAllowanceNormalisesZeroCapAndZeroTimestamp`)

## Four quantities that must not be mixed up

| Quantity | What it is | What it is not |
| --- | --- | --- |
| **One-off budget** (`period = 0`) | the most cumulative input until the owner sets the allowance again (`test_periodZeroIsLifetime`) | |
| **Refill amount** (`refill` every `period`) | what is added at each refill moment while the balance is below the cap | **not a cap on spending within a period**: unused allowance accumulates and can be spent at once (`test_moreThanOneRefillAmountSpentWithinOnePeriod`: 0.05 spent in one period with a refill of 0.02) |
| **Accumulation cap** (`maxRefill`) | the level at which refills stop (`test_severalIntervalsAtOnce_cappedAtMaxRefill`, `test_refillIsCutAtTheCap`) | not a cap on a balance the owner sets directly: a balance above it stays, and is neither refilled nor cut (`test_balanceAboveMaxRefillNeitherRefillsNorShrinks`) |
| **Lifetime spending** | with a periodic allowance it grows with every elapsed period and has no fixed limit (`test_lifetimeExceedsOnePeriod`: 0.13 spent with a cap of 0.05) | not bounded by the cap or by the refill amount |

Two special cases:

- `period > 0` with `refill = 0` gives **no continuing credit**
  (`test_refillZeroGivesNoContinuingCredit`). A period alone means nothing.
- An **owner reset replaces** what was left. It does not add to it and can lower it; the refill
  grid restarts at the new timestamp (`test_partialSpendThenOwnerReset`). Every reset starts a new
  budget, so resets raise lifetime spending by whatever the owner sets.

What can be said without an owner action: by time `t`, total input is at most
`balance set + refill × whole periods elapsed since timestamp`, and one swap moves at most the
larger of the cap and the balance the owner set (both checked after every step of the sequence
tests, without the model). Only a one-off budget is a lifetime bound.

## Worked example

The allowance used in `test/AllowanceBoundaries.t.sol`: balance 0.03 WETH, refill 0.02 WETH every
day, cap 0.05 WETH, set at time `t0`. `test_workedExample` runs this table row by row.

| Time | Event | Effective allowance after it | Stored `balance`, `timestamp` |
| --- | --- | --- | --- |
| `t0` | owner sets the allowance | 0.03 | 0.03, `t0` |
| `t0` | agent swaps 0.03 | 0 | 0, `t0` |
| `t0 + 1 day − 1 s` | nothing; any swap is rejected | 0 | 0, `t0` |
| `t0 + 1 day` | first refill moment, no call | 0.02 | 0, `t0` (stale) |
| `t0 + 2 days` | second refill moment, no call | 0.04 | 0, `t0` (stale) |
| `t0 + 3 days` | third refill moment: 0.06 would pass the cap | 0.05 | 0, `t0` (stale) |
| `t0 + 3 days` | agent swaps 0.05 in one call | 0 | 0, `t0 + 3 days` |

By day 3 the agent has moved 0.08 WETH: more than the cap (0.05), more than one refill amount
(0.02), and 0.05 of it in a single period. Each of those numbers is a different quantity; the
section above keeps them apart.

## Refill moments

- Refill moments lie on a grid: `timestamp + k × period`. One second before a moment there is no
  refill; at the moment and after it there is (`test_oneSecondBeforeRefill`,
  `test_atRefillMoment`, `test_oneSecondAfterRefill`).
- The grid does not restart when the agent spends. A spend halfway through a period is followed by
  a refill half a period later (`test_refillGridDoesNotRestartAtSpend`).
- Several elapsed moments are credited together, up to the cap
  (`test_severalIntervalsAtOnce_cappedAtMaxRefill`).
- A refill is credited once, however many calls arrive in the same second
  (`test_repeatedExecutionsAtTheSameTimestamp`).
- A `timestamp` in the past grants the moments already elapsed at once; one in the future delays
  the first refill to `timestamp + period` (`test_pastTimestampGrantsElapsedIntervals`,
  `test_futureTimestampDelaysTheFirstRefill`).

## Stored record versus effective allowance

Roles accounts lazily. `allowances(key)` shows the balance and the latest refill moment **as of
the last call that used the allowance and was not reverted**. Between such calls the record is
stale: it can show a balance of zero while the agent can spend
(`test_storedRecordIsStaleUntilUsed`). The Roles source at the pinned commit has no view
function for the effective allowance (read from the source, not a test result).

**Consequence for a reader of onchain data, and for #10:** the spendable amount at a block is not
the stored `balance`. It has to be computed from the five fields and the block time. The
reference model in `test/utils/AllowanceModel.sol` does this one refill moment at a time and
agreed with the deployed contract in every sampled sequence. The model is valid only for records
that do not overflow (see the edge cases below): for those, the agent can spend nothing, whatever
the arithmetic says. A reader has to check for them first.

## Failed and rejected calls

- A call above the effective allowance is rejected by Roles with
  `ConditionViolation(AllowanceExceeded, key)`. Nothing is stored, not even the refills that had
  become due (`test_oneWeiOver`, `test_rejectedCallStoresNothing`).
- A call Roles allows whose swap then fails (sent with `shouldRevert = false`) consumes nothing.
  The refills that had become due are stored. The allowance is neither lost nor credited twice
  (`test_failedExecutionConsumesNothing`, `test_failedExecutionAfterRefillMomentStoresTheAccrual`,
  `test_failThenSucceedRepeated`).
- With `shouldRevert = true` the whole call reverts with `ModuleTransactionFailed()` and nothing is
  stored (`test_shouldRevertTrueRevertsEverything`).
- The agent cannot change its allowance: a direct call reverts as owner-only
  (`OwnableUnauthorizedAccount`), and through its role the call is rejected because Roles is not
  a permitted target (`test_agentCannotChangeItsAllowance`).

## Observed edge cases

- **Zero amount.** A swap of zero input is allowed by Roles, also when nothing can be spent. It
  fails in the pool, moves nothing, and stores the due refills like any other allowed call
  (`test_zeroAmountAtRefillMomentIsObserved`, `test_zeroAmountWithNothingToSpend`). It says
  nothing about the allowance boundary.
- **Amounts above 128 bits.** An amount whose low 128 bits are within the allowance is still
  rejected with `AllowanceExceeded`; so are the router's "contract balance" value (`2**255`) and
  the largest word (`test_amountsAbove128BitsAreRejected`).
- **Refill overflow.** If `refill × elapsed periods` does not fit in 128 bits, calls that use the
  allowance revert with an arithmetic panic; the test shows two such calls a day apart, and the
  source gives no way out but an owner reset. No input moves. It is a lock-out, not extra
  spending, and it is not an `AllowanceExceeded` rejection: Bursar's classifier must not report
  it as an expected rejection (`test_refillOverflowIsObserved`).
- **Timestamp overflow.** The same lock-out when `timestamp + period` does not fit in 64 bits (a
  period or a grid start near the largest value), whatever the balance
  (`test_timestampPlusPeriodOverflowIsObserved`). Found by the whole-branch review. An inspector
  that reads such a record must not report its balance as spendable.

## Sequences

`test/AllowanceSequenceFuzz.t.sol` runs sequences of spends, forced failures, time warps and
owner resets. After every step three things must agree: the reference model, the closed-form
bound above (computed without the model, restarted at each owner reset from the new balance
only), and the Safe's WETH balance. Each spend is sorted into *rejected by Roles*, *allowed and
executed*, or *allowed but failed downstream*; the three are never merged. Sequences in which
everything is rejected are kept. A scripted sixty-step sequence asserts minimum counts for
rejections, executed swaps, forced failures, exact-amount sends and exact probes. Breaking the model
on purpose (no cap; a failure that moves the grid) made all three tests fail, so they are not
satisfied trivially.

## More than one role (cross-role isolation)

`test/CrossRoleIsolation.t.sol`: one agent with two roles on the same input token, separate
allowance keys, different paths and owner floors. **A test configuration, not a supported one**
(the preset requires an agent without other roles).

- Each role accepts only its own path, and its own floor or a stronger one
  (`test_pathOfTheOtherRoleRejected`, `test_weakerFloorWithCorrectPathRejected`,
  `test_strongerFloorAcceptedByTheWeakerRole`).
- Spending through one role consumes only that role's allowance; exhausting one leaves the other
  whole, in both directions (`test_spendingConsumesOnlyTheOwnAllowance`,
  `test_exhaustingRoleALeavesRoleB`, `test_exhaustingRoleBLeavesRoleA`,
  `testFuzz_crossRoleSequence`).
- When a call breaks two conditions, Roles reports one: an exhausted role called with the other
  role's path is reported as `AllowanceExceeded`, not as a wrong path. The path and the floor are
  therefore tested on their own, with everything else valid.
- **Approvals are shared.** The Safe's ERC-20 and Permit2 approvals belong to the Safe and the
  token, not to a role. Applying a second preset on the same input token overwrites them with the
  second budget (`test_secondPresetOverwritesTheSharedApprovals`). In these tests they are raised
  so that the allowances are the only caps (`test_sharedResourcesCoverBothRoles`).

## How this relates to the preset

The #7 preset sets a **one-off budget** (`period = 0`). Periodic refill is Roles behaviour an
owner can configure; it is not part of the preset and nothing in `src/` sets it. The preset's
approvals, capped at the budget, are a second and separate cap
(`test_refillOnPresetStateNeedsTheApprovalsToo`).

## Limits

- One input token (WETH), one router version, single hop, a local fork at one block with warped
  time. One allowance key per role, each used by one condition; shared allowance keys are excluded
  by precondition 2 of the preset and are not tested.
- The sequence tests sample configurations (balance up to 0.05 WETH, refill up to 0.02 WETH, cap
  none or up to 0.1 WETH, period none or 60 seconds to one day) and twelve steps per run; shorter
  periods and longer runs are in the deterministic tests only. Seven in eight sampled values are
  spread over the range and one in eight is small (dust). The counts of each outcome in the
  recorded run are in [08-testrun.txt](../spikes/08-testrun.txt). The owner always sets the grid
  start to the time of the call in these sequences; past and future starts are in two
  deterministic tests only.
- The model is a second, differently built implementation of the rules as read from the source.
  Agreement supports the description. It does not establish that the deployed code was compiled
  from that source (issue #37).
- Fuzzing is evidence over sampled inputs, not a proof.
