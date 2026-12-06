# Spec #18 (remaining scope): prize selection and Uniswap submission preparation

Sun 6 December 2026. Issue [#18](https://github.com/iam-dev/bursar/issues/18) ("Complete partner
prize requirements"). **Status: approved by the builder with amendments F1 to F3, 6 December 2026,
about 00:56 Netherlands time; no second approval round.** Branch `task/18-prize-selection` from
`main` (`774b415`), authorised by the builder. Documentation only; feature freeze stays in effect.
Timebox: one hour. No public transaction is authorised.

The `FEEDBACK.md` part of #18 was specified earlier in
[`18-uniswap-feedback.md`](18-uniswap-feedback.md) (subtasks 18.1 to 18.6). This spec adds 18.7 to
18.9 and keeps that numbering (F1).

## Builder decisions (6 December 2026)

| Item | Decision |
| --- | --- |
| Partner prize | Uniswap Foundation only |
| ENS integration | Cut from hackathon scope |
| #19 optional features (ENS, result export, multiple roles) | Deferred |
| Entry category | Building from Scratch, subject to eligibility confirmation |
| Judging selection | Top 10 Finalist & Partner Prizes |

## Amendments

- **F1 Numbering:** 18.5 is the builder's review of `FEEDBACK.md` and removal of the draft label;
  18.6 is the Uniswap Developer Feedback Form submission and confirmation. Both stay with the
  builder. New work is 18.7 to 18.9.
- **F2 Evidence refresh:** from `docs/spikes/17-testrun.txt`: 233 Foundry tests in 30 suites, zero
  failures, commit `746fdd7`, upstream Base fork block 65,890,000; stated as the full Foundry suite,
  not a count of Uniswap-specific tests. The stale sentence that later commits changed only documents
  and the link-check script is removed. The `V3TooLittleReceivedPerHop` argument order is corrected to
  `(hopIndex, minPrice, price)`, as the classifier decodes it (`src/sim/Classifier.sol:215`). Earlier
  run references and findings are kept. No new RPC run.
- **F3 Eligibility apart:** the form selections are recorded as the builder's intended submission
  choices. The pre-kickoff disclosure and Classic track eligibility stay open; selecting "Building
  from Scratch" is not evidence of organizer approval.

## Subtasks

Each ends with at least one commit of its own, prefixed `#18.N:`.

### #18.7 Record the prize selection decision

- Entry in `docs/decisions.md` with the decisions above, the reason ENS is not entered (no ENS
  integration; #19 is P2 and first on the cut order) and the open eligibility items (F3).
- **Done when:** the entry is committed and makes no claim of organizer approval.
- **Verify:** `grep -n "Prize selection" docs/decisions.md`.

### #18.8 Refresh `FEEDBACK.md`

- Update the out-of-date parts only (F2): "What we built" (the inspector, interface and MCP server
  are merged; still local fork, no public deployment), the evidence table's test run, the
  per-hop error argument order. Draft label stays (18.5 is the builder's).
- **Done when:** the changes in F2 are made and `script/check-feedback.sh` exits 0.
- **Verify:** `script/check-feedback.sh`.

### #18.9 Uniswap applicability paragraph

- `docs/submission/uniswap-prize.md`: the builder's paragraph, paste-ready, followed by permalinks
  pinned to `2db429f` from the README: router and Permit2 addresses, condition tree, swap calldata
  builder, error decoding.
- **Done when:** the file exists and every link resolves to the cited lines.
- **Verify:** `git show 2db429f:<path> | sed -n '<x>,<y>p'` for each link.

### Mirror and pull request

- `AI-USE.md` row (four columns); subtasks on issue #18 and its Notion task; PR to `main`.

## Not in scope

ENS or any other integration, product changes, new fork tests, the feedback form submission (18.6),
the ETHGlobal submission (#22). After the builder submits the form, the baseline (submitted URL,
`FEEDBACK.md` commit, confirmation) is recorded on #18 under the `FEEDBACK.md` rule.
