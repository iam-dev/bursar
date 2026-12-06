# Spec #19: optional P2 items (ENS identity, result export, multiple roles)

Sun 6 December 2026. Issue [#19](https://github.com/iam-dev/bursar/issues/19). **Status: planning record. Not approved by the builder 6 Dec; no waiver; nothing is built.** Original status: draft,
awaiting the builder's decision. Nothing is built before it.** P2, execution order 25, first on the
cut order.

## Conflict with recorded decisions

The builder asked on 6 Dec (about 03:15 CET) to do #19 now. Two recorded rules stand against it, and
Claude Code does not override either on the builder's behalf:

1. **The task's own done-when:** "Only started after every P0 gate passes." #9 (deployment) has not
   passed, and #16, #21 and #22 are open.
2. **Prize selection, 6 Dec 2026** (`docs/decisions.md`): "ENS is not entered and its integration is
   cut from the hackathon scope; the other optional #19 features (result export, multiple roles) are
   deferred."

To start any part of #19, the builder records in `docs/decisions.md` that the gate is waived for that
part, and which part.

## Options, smallest first

| Part | What it is | Effort | Needs | Recommendation |
| --- | --- | --- | --- | --- |
| **Result export** | A "Download evidence (JSON)" button in the inspector that saves the three results exactly as shown: role, block number and hash, source label (recorded local fork), configuration match, each control with its decoded reason, overall verification | about 1 hour | nothing external | The only part worth considering, and only after #9 and #16 |
| **Multiple roles** | Verify more than one role on a Safe | a day or more | new inspector logic and presets | Do not start: other roles are already listed as outside the verified scope, which is the honest claim |
| **ENS identity** | Name the demo Safe and agent with ENS names that resolve on Sepolia or Mainnet | 2 to 3 hours | a name registration transaction (builder broadcast), resolution in the UI | Do not start: no ENS prize entry (decision of 6 Dec), and it needs a public transaction |

## Subtasks (only if the builder approves result export)

Each ends with a commit of its own, prefixed `#19.N:`.

- **19.0 Setup:** this spec plus the builder's waiver in `docs/decisions.md`. Done when both are
  committed.
- **19.1 Export:** a pure function that builds the export object from the view model already on
  screen (no new reads), and a button that downloads it as `bursar-evidence-<role>-<block>.json`. The
  object keeps the three results separate and carries the evidence level label. Unknown and
  inconclusive values are exported as such, never dropped. Done when unit tests cover a matching,
  a mismatching and an inconclusive recording. Verify: `cd app && npx vitest run test/export.test.ts`.
- **19.2 Checks:** typecheck, app tests, build, `check-bundle`, browser suite. Done when all pass.
- **19.3 Record and mirror:** `AI-USE.md` row, issue #19, Notion, PR.

ENS and multiple roles have no subtasks here; they stay cut unless the builder records otherwise.
