# #15 Permission drift: before-and-after replay

Issue: [#15](https://github.com/iam-dev/bursar/issues/15) · Notion: "Demo: before-and-after replay and
permission drift" · Branch: `task/15-permission-drift` · Timebox: about two hours (builder, 5 Dec 18:01).

Status: **draft, awaiting the builder's approval.** No implementation before approval.

## Goal

Show, on the local Base fork, that a change to the onchain configuration changes Bursar's result.
The same role and Safe are recorded **before** and **after** one mined owner transaction that
raises the preset's allowance from 0.05 WETH to 0.10 WETH. Before: "matches preset" and the six
named controls. After: "permission mismatch", and the earlier verification is no longer presented
as current.

Evidence level: **C, recorded local-fork evidence**. Labelled as such everywhere. No public
transaction; #9 stays outstanding.

## Acceptance (from the issue and the builder's instruction, 5 Dec)

- A1. Same fixture (Safe, Roles module, role key, agent) before and after; the owner transaction is
  mined on the local fork between block N (before) and block M (after), M > N.
- A2. The owner transaction is verified itself: Safe `ExecutionSuccess` (no `ExecutionFailure`),
  exactly one decoded `SetAllowance` event for the preset's allowance key with balance
  0.10 WETH, refill 0, period 0, and the allowance record read back from storage at M.
- A3. After: the inspector reports **permission mismatch**, with the failing check
  `allowance-above-budget`. The result is not "unknown": mismatch and unknown stay distinct.
- A4. Before evidence is invalidated: the before configuration result and the before controls are
  from block N; under the existing evidence-context rule (`overallVerification`, `sameContext`)
  they cannot support the after configuration, and the overall result after is "not verified".
- A5. Only the allowance changed: the inspector checks `roles-wiring`, `agent`, `grants`,
  `approvals` and `other-roles` have the same status and detail before and after; membership,
  scope word and condition pointer, ERC-20 and Permit2 approvals and Safe balances are unchanged.
- A6. Starting balances and permissions documented (below), with a repeatable reset procedure.
- A7. Two successful end-to-end replays from a fresh fork without manual fixes, with commands and
  outputs recorded in the Result section.

## Decisions

- D1. **Mismatch, not unknown.** The issue's "done when" says the permission change "moves the result
  to 'unknown'". Under the inspector's classification, a readable, supported configuration that
  differs from the preset is "permission mismatch"; "unknown" is kept for unsupported or unreadable
  configurations (the existing periodic-refill record shows that case). The builder chose the
  allowance raise and mismatch on 5 Dec. **To confirm by the builder:** the Notion "done when" and
  the video line "the screen moves to unknown" are reworded to "permission mismatch". Claude does
  not change the "done when" itself.
- D2. The change is one owner call, `IRoles.setAllowance(key, 0.10 ether, 0, 0, 0, 0)`, through the
  Safe with the pre-approved owner signature (same pattern as #13's `buildRevocation()`). Roles
  stores `maxRefill = 0` as `type(uint128).max`, so the allowance stays one-off; only the balance
  is above the 0.05 WETH budget.
- D3. The ERC-20 and Permit2 approvals stay at 0.05 WETH (owner-held, unchanged). The spendable
  amount is still capped by them; Bursar's finding is about the role's configuration, not a claim
  that 0.10 WETH can be spent. The card says so in one line.
- D4. No controls are re-run after the change: the after result is a configuration mismatch, which
  alone means "not verified". No new control type, no drift watcher, no expiry timer (mentor idea 3
  stays "detection on refresh only").
- D5. A new `drift` fixture is appended **last** in `InspectorFixtures.s.sol` and recorded with
  `BURSAR_RECORD_ONLY=drift`, so the frozen #12 and #13 records keep their addresses and blocks.
- D6. Replays write to a scratch output (`BURSAR_RECORD_OUT`), not over the committed record, and
  compare the two runs on everything except block hashes, timestamps and transaction hashes.
- D7. `FEEDBACK.md` is not changed: this is a Roles-only finding (CLAUDE.md scope rule).

## Starting state (A6)

From `script/InspectorFixtures.s.sol` on a fresh anvil fork of Base at block 65,890,000:

| Item | Value |
| --- | --- |
| Safe | 1-of-1, owner = anvil development account 0; Roles module enabled; no other module, no guard |
| Agent | `address(keccak256("bursar.inspector.agent"))`, no code, impersonated on the local anvil only |
| Role | demo role key; agent is the only member; preset grants only (one target, one selector, no delegatecall) |
| Allowance | preset key, balance 0.05 WETH, one-off (refill 0, period 0) |
| Approvals | ERC-20 WETH → Permit2 and Permit2 → router, 0.05 WETH each, owner-held |
| Safe balance | 0.05 WETH (`SAFE_WETH`) |

The recorded file lists the actual values read before and after (A5), so the table is checked by
the recording, not only stated.

## Reset procedure (A6)

1. Stop any anvil from an earlier run (the launcher kills its own on exit).
2. `cd app && BURSAR_RECORD_ONLY=drift BURSAR_RECORD_OUT=<scratch dir> npm run record`.
   The launcher starts a fresh loopback anvil at 65,890,000, deploys all fixtures (the `drift`
   fixture last), and runs the transition with its checks. Nothing is reused from an earlier run.
3. Requires `BASE_RPC_URL` (upstream, given to anvil only) and Foundry on `PATH`.

## Design

- `src/presets/RaiseAllowance.sol`: `RaiseAllowance.call(roles, key, balance)` returns the one
  `U.OwnerCall` for `setAllowance(key, balance, 0, 0, 0, 0)`.
- `test/PermissionDrift.t.sol` (on `SafeRolesFixture`): apply preset; owner raises to 0.10; assert
  event, storage, unchanged membership/scope/approvals/balances; the inspector-relevant allowance
  balance is now above the budget.
- `script/SimRecords.s.sol`: `buildDrift()` writes `drift-tx/drift.json {to, data}`.
- `app/record/drift.ts`: `recordDrift(url, rpc, f, registry)`, shaped like `recordRevocation`
  (before inspect + controls; send; verify receipt, event, storage; after inspect; A4 and A5 checks).
- `app/record/record.test.ts`: `DRIFT` case → `app/src/recorded/drift.json`.
- `app/src/model.ts` + a `Drift` card in the interface: statement
  "The owner raised the role's allowance from 0.05 WETH to 0.10 WETH. The configuration no longer
  matches the preset; the earlier verification is no longer current." Recorded local-fork label.
- Tests: `app/test/model.test.ts`, `app/test/recorded.test.ts`, one e2e test with a screenshot.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 15.0 | Spec approved, checklist mirrored to issue #15 and Notion | Builder approves; mirrors match | read issue and Notion |
| 15.1 | Encoder and fork test | `PermissionDrift.t.sol` passes; A2 and A5 asserted in Solidity | `forge test --match-path test/PermissionDrift.t.sol --fork-url $BASE_RPC_URL` |
| 15.2 | `drift` fixture and `buildDrift()` | fixture appended last; earlier fixture addresses unchanged | `npm test` in `inspector/` |
| 15.3 | Recording | `drift.json` written; A1 to A5 checked by the recorder | `cd app && BURSAR_RECORD_ONLY=drift npm run record` |
| 15.4 | Interface card and tests | card shows before/after, mismatch, invalidated verification, level C label | `npm test && npm run e2e` in `app/` |
| 15.5 | Reset and two replays | two fresh-fork runs pass with no manual step; outputs equal modulo hashes and timestamps | the reset command twice; logs in Result |
| 15.6 | Result, AI-USE.md, CI, PR | CI green; PR open to `main` | GitHub checks |

## Out of scope

Public transactions, live drift on a pasted Safe, a drift watcher or expiry, new control types,
changes to #12 or #13 records, FEEDBACK.md.

## Result

_To be filled in after implementation._
