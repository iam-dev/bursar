# #13: Role revocation flow (spec)

Drafted Sat 5 December 2026, about 16:27, by Claude Code. **Status: conditionally approved by the builder on 5 December 2026
(approach A, amendments F1 to F5 below); push allowed; no further approval round within these
amendments.** Issue: [#13](https://github.com/iam-dev/bursar/issues/13). Notion task: "Role revocation
flow". Proposed branch: `task/13-revocation`, started from `task/12-execution-evidence` (it needs the
#12 recording pipeline); brought up to date by merge, never rebased. Push authorized (builder, 5 December).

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

## Builder decisions (5 December 2026)

1. **Approach A: remove the agent's membership** of the supported role with one owner call,
   `assignRoles(agent, [roleKey], [false])`, encoded with the typed Solidity interface
   (`IRoles.assignRoles`). The underlying permission configuration is preserved.
2. `task/13-revocation` may be pushed.
3. A mined owner transaction **on the local fork** is accepted for the level C implementation and
   the recorded demonstration. Revocation on public Base stays conditional on #9 **and** a separate,
   explicit broadcast authorization (13.6). No public transaction is authorized.

Options B (revoke the router target: dormant scope, affects every member) and C (full removal, three
calls) were considered and not chosen; B stays documented as the #10 finding above.

## Amendments (builder, 5 December 2026)

- **F1. A genuine before-and-after transition** on the same Safe, Roles module, role key and agent.
  Not two independently deployed fixtures: one fixture (`revocation`), recorded twice. BEFORE at
  block N: inspection and the six named controls, including the successful authorized swap. Then the
  owner's revocation, mined on the fork. AFTER at block M: a new inspection and the same swap again.
- **F2. The rejection is established by experiment** in 13.1. `NoMembership()` is expected; record
  the observed error and whether the agent is still an enabled module of Roles. If the operation
  instead removes module access and produces `NotAuthorized`, report it and review the attribution
  with the builder before continuing. No silent substitution.
- **F3. The revocation transaction is verified itself,** not only by its outer receipt: Safe
  execution succeeded (`ExecutionSuccess`, no `ExecutionFailure`), the Roles `AssignRoles` event
  names the agent, the role key and `false`, the membership word in Roles storage is 0, and the
  transaction hash, block number and block hash are recorded. The inspector result at block M
  reflects the new state. All of it is labelled local-fork evidence.
- **F4. What stays unchanged** is asserted: condition bytes, allowance record and balance, owner-held
  approvals (WETH to Permit2, Permit2 to the router), treasury balances. The interface says:
  "Agent membership revoked. The underlying permission configuration remains stored." It never
  claims that all authority everywhere was revoked or that the allowance or approvals were cancelled.
- **F5. The previous verification is invalidated.** The current verdict comes from the new
  inspection at block M. The BEFORE controls belong to block N and, by the existing evidence-context
  rule (block hash), cannot contribute to the AFTER verdict. The expected rejection after revocation
  shows that revocation worked; it is not evidence for a verified role. A revoked role is never
  "verified within scope".

Keep it minimal: one revocation operation, one before-and-after recording, one interface entry. No
general role management, no wallet connection, no automated repair.

## Design

1. **Owner call.** `src/presets/RevokeMembership.sol`: `call(roles, agent, roleKey)` returns the
   preset's `OwnerCall` for `IRoles.assignRoles(agent, [roleKey], [false])`. Used by the fork test, the
   fixture script and the recording, so there is one encoder.
2. **Fork test (`test/Revocation.t.sol`, on `SafeRolesFixture`).** Apply the demo preset; the
   authorized swap from the agent succeeds; record calldata. Snapshot what must stay (F4). Owner
   revokes through the Safe: assert `ExecutionSuccess`, the `AssignRoles` event, membership word 0
   (`vm.load` at the literal slots). The agent is still an enabled module of Roles (F2). The
   byte-identical swap from the agent reverts with the observed error; everything in the snapshot is
   unchanged. A second test fixes the expectation: anything other than the observed error fails.
3. **Fixture.** `script/InspectorFixtures.s.sol` gains `revocation` (a demo copy, registered).
   Nothing else changes in it.
4. **Recording (`app/record/record.test.ts`).** For `revocation`: BEFORE = inspect at N + six named
   controls (the existing #12 path); the owner's revocation is built by `SimRecords.buildRevocation()`
   (Safe `execTransaction` calldata with the owner's pre-approved signature) and sent from the
   unlocked owner on the loopback anvil; the receipt and logs are checked (F3); AFTER = inspect at M +
   one control `revoked-swap` built by `SimRecords.buildRevoked()` with the BEFORE deadline, so its
   calldata is byte-identical to BEFORE's `authorized-swap` (asserted), expectation
   `RolesRejection(NoMembership)`, classified by the existing classifier (it already accepts
   `NoMembership` as a Roles rejection when expected). F4 in the recording: the state reads of #12
   (balances, allowance record, approvals) are equal before and after, and every inspector check
   other than membership has the same status before and after (so the condition tree read from
   storage is still the preset's). Written to `app/src/recorded/revocation.json` as the AFTER
   inspection plus a `revocation` section: BEFORE (block, hash, result, verdict, controls),
   transaction (hash, block, hash, events, membership word), unchanged reads, AFTER control.
5. **Model and interface.** The recorded case "Demo Safe before and after the owner revoked the
   agent's membership" shows the AFTER state as current: configuration mismatch (`agent-not-member`),
   overall **not verified**. A revocation card states the transition in plain words: BEFORE (block N,
   verified within scope, swap succeeded) → owner transaction (hash, block) → AFTER (block M, not
   verified, the same swap rejected by Roles `NoMembership`), with the F4 sentence. Execution
   evidence for the AFTER verdict uses the existing rule only: the BEFORE controls are passed with
   their own context and are refused for block M (F5). No before-and-after replay view (#15).

## Subtasks

| # | Work | Done when | Verify |
| --- | --- | --- | --- |
| 13.0 | Spec amended and pushed; checklist on issue #13 and the Notion task; review in AI-USE.md | this file on `origin/task/13-revocation`; checklist mirrored | `git log origin/task/13-revocation -1` |
| 13.1 | `RevokeMembership` encoder and fork test: swap succeeds, owner revokes, F3 checks (event, storage word, module still enabled), the same swap rejected with the **observed** error, F4 unchanged; wrong-error expectation fails | tests pass at the pinned block; the observed error is recorded here; work stops if it is not `NoMembership` | `forge test --fork-url $BASE_RPC_URL --match-path test/Revocation.t.sol -vv` |
| 13.2 | `revocation` fixture; `buildRevocation()` and `buildRevoked()` in `SimRecords`; `revoked-swap` control in `NamedControls` | Solidity tests pass, including a `NamedControls` test that `revoked-swap` calldata equals `authorized-swap` for the same deadline | `forge test --match-path test/NamedControls.t.sol` |
| 13.3 | Recording: BEFORE, mined revocation with F3 checks, AFTER, F4 comparisons; `revocation.json` committed from an actual run | recording passes; app tests assert BEFORE verified at N, AFTER mismatch and not verified at M, the revoked swap an expected rejection with an established reason, BEFORE controls refused for M | `cd app && npx vitest run` |
| 13.4 | Model and interface: recorded case, revocation card with the F4 sentence, level C label; browser test and screenshot | e2e passes; screenshot committed | `cd app && npm run e2e` (corrected 6 Dec, #16.7.8: the e2e suite runs on Vitest; this cell said `npx playwright test --trace off`) |
| 13.5 | Result section here, AI-USE.md, PR (base `task/12-execution-evidence`, later `main`) with CI green | PR open, CI green | `gh api "repos/iam-dev/bursar/actions/runs?branch=task/13-revocation&per_page=1"` |
| 13.6 | **Conditional (#9 and a separate broadcast authorization):** owner revokes on Base; inspector refresh; the agent's swap simulated live | not started without both; never marked done otherwise | n/a |

`FEEDBACK.md`: no subtask. Revocation is a Roles-only finding and does not change the Uniswap
integration (CLAUDE.md scope rule for `FEEDBACK.md`).

## Result

| # | Commit | Evidence |
| --- | --- | --- |
| 13.1 | `d2397ec` | `test/Revocation.t.sol`, 3 tests pass at the pinned fork block 65,890,000. **Observed (F2):** after `assignRoles(agent, [roleKey], [false])` the byte-identical swap reverts with `NoMembership()` (`0xfd8e9f28`, no arguments); the agent remains an enabled module of Roles, so this is not `NotAuthorized`. F3: Safe `ExecutionSuccess`, no `ExecutionFailure`, `AssignRoles(agent, [roleKey], [false])`, membership word 1 before and 0 after. F4: scope word, condition bytes, allowance record, Permit2 and ERC-20 approvals and Safe balances equal before and after |
| 13.2 | `247d06a` | `revocation` fixture (appended last, so earlier fixtures keep their addresses); `NamedControls.revoked`; `SimRecords.buildRevocation()` / `buildRevoked()`. `NamedControlsTest`: 8 passed (revoked-swap calldata equals authorized-swap); inspector tests: 42 passed |
| 13.3 | `217ac26`, `9847334`, `4bc41da` | `app/src/recorded/revocation.json` from an actual run (`BURSAR_RECORD_ONLY=revocation npm run record`; the other recorded cases were not regenerated). BEFORE: matches preset at block 65,890,314, six controls as expected. Transaction `0x6fb7…7abf`, block 65,890,315, `ExecutionSuccess`, `AssignRoles(agent, [roleKey], [false])`, membership word 1 → 0, agent still an enabled module. AFTER: permission mismatch (`agent-not-member`) at 65,890,315; `revoked-swap` byte-identical to BEFORE's swap, expected rejection, `NoMembership`. F4: Safe balances, allowance record, Permit2 and ERC-20 approvals equal; inspector checks roles-wiring, agent, grants, allowance, approvals, other-roles equal in status and detail |
| 13.4 | `f5898b6` | Recorded case "Demo Safe before and after the owner revoked the agent's membership"; revocation card with "Agent membership revoked. The underlying permission configuration remains stored."; F5 shown with the existing rule ("execution evidence is about a different blockHash"). App tests 80 passed; `#13` browser test passed; screenshot `app/e2e/screenshots/recorded-revocation.png`; build and bundle check passed |
| 13.5 | `aeae054` | PR [#45](https://github.com/iam-dev/bursar/pull/45) (base `task/12-execution-evidence`); CI green on `aeae054`. 13.6 not started (#9 and a separate broadcast authorization) |

## Wording

"Revoked" names the owner action and its observed effect only. Not "removed all permissions" (the
function scope, the allowance record and the owner-held approvals stay stored), not "secure" or
"safe". A revoked
role is **not verified**; the interface never presents revocation as assurance about the wallet.

## Out of scope

Revocation on Base before #9 and a go-ahead; a revoke button that signs or sends anything; other
roles; before-and-after replay and drift (#15); changes to the inspector or the verification rule.
