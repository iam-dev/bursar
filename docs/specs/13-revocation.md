# #13: Role revocation flow (spec)

Drafted Sat 5 December 2026, about 16:27, by Claude Code. **Status: draft, awaiting the builder's
approval.** Issue: [#13](https://github.com/iam-dev/bursar/issues/13). Notion task: "Role revocation
flow". Proposed branch: `task/13-revocation`, started from `task/12-execution-evidence` (it needs the
#12 recording pipeline); brought up to date by merge, never rebased. **Push not yet authorized.**

**Done when (Notion, issue #13):** the owner revokes the role; the revocation is confirmed onchain;
the inspector refreshes to the new state; a previously valid swap fails afterwards.

Definition of done (CLAUDE.md): "Revocation: a previously authorized swap fails after the role is
revoked."

## Constraints

- No mainnet broadcast without the builder's go-ahead in the session. #9 (deployed demo Safe) is
  outstanding. **This spec delivers revocation on the local fork (level C), recorded and labelled as
  such.** "Confirmed onchain" means: confirmed on the local Base fork by a mined owner transaction,
  its receipt, its event and a storage read. Revocation on Base itself is subtask 13.6, conditional on
  #9 and on the builder's explicit go-ahead; it is not done by this spec.
- #10 (inspector) and #11 (interface) are frozen; #12 is in review. #13 adds a fixture, a fork test,
  a recorded case and one interface entry; it changes neither the inspector, the verification rule
  nor the classifier's decisions, except where a subtask says so.
- Bursar itself never revokes anything on a user's Safe (the inspector "reports, never revokes").
  The revocation is an **owner** action, performed by the fixture or test as the owner; Bursar
  inspects and tests the result.

## Finding carried forward (#10, `docs/decisions.md`, 5 December)

`RevokeTarget(role, target)` sets the target clearance to `None` but **does not delete the role's
function scopes** for that target (`PermissionBuilder.revokeTarget`, Roles v2.1.1 at `6ccfb2c`). The
scope stays in storage, dormant, and takes effect again if the target is scoped again. Fixtures
`target-revoked` (mismatch, dormant-scope warning) and `rescoped` (matches preset) already show this.

Consequence for #13: **revoking effective authority and deleting stored configuration are different
claims.** The interface and README must say which one a revocation achieved. A revoked target with a
dormant scope is "authority revoked, configuration still stored", not "permissions removed".

## Decision needed from the builder (D1): what "revokes the role" means

| Option | Owner calls | Agent's next swap (expected, to be observed in 13.1) | Stored configuration afterwards | Inspector result (existing checks) |
| --- | --- | --- | --- | --- |
| **A. Remove membership** (recommended) | `assignRoles(agent, [roleKey], [false])` | Roles rejects before any condition is checked: `NoMembership()` | target, scope and allowance unchanged | mismatch: `agent-not-member` |
| B. Revoke the router target | `revokeTarget(roleKey, ROUTER)` | `ConditionViolation(TargetAddressNotAllowed)` | `execute` scope still stored (dormant) | mismatch, dormant-scope warning (fixture `target-revoked`) |
| C. A, then B, then `revokeFunction` | three calls | `NoMembership()` | target cleared and function scope deleted; allowance record remains | mismatch |

Recommendation: **A**, because it removes exactly the agent's authority over the role in one call,
is the action an owner would take to stop an agent, and its rejection names membership rather than a
target. B is kept as the documented limit (dormant scope). C is more than "revoke the role" and needs
three owner calls. The expected errors in the table come from the pinned Roles source and
`src/sim/KnownErrors.sol`; 13.1 must observe them on the fork before anything relies on them. If the
observed error differs, work stops and the builder is told.

## Design (for option A; B differs only in the call and the expected error)

1. **Fixture.** `script/InspectorFixtures.s.sol` gains `revoked`: the demo configuration, the
   0.01 WETH swap of `after-swap` executed by the agent (the previously valid swap), then the owner's
   revocation as a Safe transaction. Registered like the others. Nothing else changes.
2. **Fork test (`test/Revocation.t.sol`).** On the pinned fork: apply the preset; the authorized swap
   from the agent succeeds; the owner revokes through the Safe; assert the receipt, the
   `AssignRoles` event and the membership storage word; the **same** swap calldata from the agent then
   reverts with the decoded Roles error and no state change (WETH, USDC, allowance balance unchanged).
   A second test reverts with any other error → the test fails (no "any revert passes").
3. **Classification of the post-revocation swap.** The existing classifier gets one expectation
   kind for this control: Roles rejection with the membership selector (`NoMembership`, already in
   `KnownErrors` and accepted by `Expectation.RolesRejection`). No differential is needed: the
   calldata is byte-identical to the baseline that succeeded before revocation, and the record
   states both the pre-revocation success and the post-revocation rejection with their blocks. Any
   other result (success, another error, downstream failure) is "unexpected success" or
   "inconclusive", never a pass.
4. **Recording.** `app/record/record.test.ts` gains a `revoked` case: the inspector reads the fixture
   at its block ("inspector refreshes to the new state"), and one control, `revoked-swap`, is
   simulated from the agent at the same block hash with the #12 pipeline. The record also names the
   revocation transaction (hash, block, event). The recorded case shows: configuration **mismatch**
   (`agent-not-member`), the previously valid swap **expected rejection** (`NoMembership`), overall
   **not verified** (by the existing rule: a mismatch never verifies).
5. **Interface.** The existing recorded-case selector shows the new case as "Demo Safe after the
   owner revoked the agent's role (level C)", with a plain line: "The owner removed the agent from the
   role at block N. The same swap that succeeded before is now rejected by Roles (NoMembership)." For
   option B, the line adds: "The router's function scope is still stored and would take effect again
   if the target were scoped again." No new screen and no before-and-after view (that is #15).

## Subtasks

| # | Work | Done when | Verify |
| --- | --- | --- | --- |
| 13.0 | Spec approved; branch pushed (once authorized); checklist mirrored to the issue and Notion | builder approval recorded here; checklist on #13 and the Notion task | `git log origin/task/13-revocation` |
| 13.1 | Fork test: positive swap, owner revocation, receipt + event + storage, the same swap rejected with the observed decoded error, state unchanged; wrong-error case fails | `forge test --match-path test/Revocation.t.sol` passes at the pinned block; the observed error matches D1 or work stops | `forge test --fork-url $BASE_RPC_URL --match-path test/Revocation.t.sol -vv` |
| 13.2 | `revoked` fixture in `InspectorFixtures.s.sol`; inspector regression case expects mismatch `agent-not-member` (or the B result) | inspector regression test passes for the new case; existing cases unchanged | `cd inspector && npx vitest run` |
| 13.3 | `revoked-swap` control: build from `NamedControls` (same calldata as authorized-swap), expectation Roles rejection with the membership selector; classifier test for success / other error / downstream failure → not a pass | Solidity tests pass | `forge test --match-path 'test/{NamedControls,Revocation}.t.sol'` |
| 13.4 | Record the `revoked` case with the #12 pipeline; the record names the revocation transaction and block | `app/src/recorded/revoked.json` committed from an actual run; app tests assert mismatch, expected rejection with reason established, not verified | `cd app && npx vitest run` |
| 13.5 | Interface entry and plain line; browser test and screenshot | e2e test passes; screenshot committed | `cd app && npx playwright test --trace off` |
| 13.6 | **Conditional (#9 and the builder's go-ahead):** owner revokes on Base; inspector refresh; the agent's swap simulated live | not started without both; never marked done otherwise | n/a |
| 13.7 | Result section here, AI-USE.md row, PR (base `task/12-execution-evidence`, later `main`) | PR open with CI green | `gh api repos/iam-dev/bursar/actions/runs?branch=task/13-revocation` |

`FEEDBACK.md`: no subtask. Revocation is a Roles-only finding and does not change the Uniswap
integration (CLAUDE.md scope rule for `FEEDBACK.md`).

## Wording

"Revoked" names the owner action and its observed effect only. Not "removed all permissions" (the
allowance record, and under B the function scope, stay stored), not "secure" or "safe". A revoked
role is **not verified**; the interface never presents revocation as assurance about the wallet.

## Out of scope

Revocation on Base before #9 and a go-ahead; a revoke button that signs or sends anything; other
roles; before-and-after replay and drift (#15); changes to the inspector or the verification rule.

## Questions for the builder

1. D1: option A (recommended), B or C?
2. May `task/13-revocation` be pushed?
3. Is a recorded level C revocation enough for the issue's "confirmed onchain", with 13.6 left
   conditional on #9, or must #13 wait for #9?
