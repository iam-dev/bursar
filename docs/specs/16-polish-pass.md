# Spec #16: polish pass

Sun 6 December 2026. Issue [#16](https://github.com/iam-dev/bursar/issues/16). **Status: draft,
awaiting the builder's approval.** P0, execution order 20. Branch `task/16-polish` from `main`
(`8cd26e9`). Timebox: two hours. Feature freeze applies: polish changes wording, layout, labels and
visibility only. It adds no feature, control, route or dependency. No public transaction is
authorized.

## Done when (Notion)

One other person understands the screen in five seconds; wording check done; nothing half-built is
visible.

## What "polish" covers

- **In:** copy and labels on `/` and `#/inspect`, spacing and contrast where something is hard to
  read, hiding or removing anything visible that does not work yet, a repeatable wording check.
- **Out:** new states, new controls, changes to the three results or their logic, restyling the
  brand, anything in `inspector/`, `src/` or `mcp/` apart from user-visible strings that break the
  wording rules.

## Subtasks

Each ends with a commit of its own, prefixed `#16.N:`.

- **16.0 Setup:** this spec. Done when committed and approved. Verify: `git log --oneline -1`.
- **16.1 Wording check as a test:** `app/test/wording.test.ts` reads the user-visible text in
  `app/src/**/*.tsx`, `app/index.html` and the MCP tool descriptions (`mcp/src/common.ts`,
  `mcp/src/*-tool.ts`) and fails on "secure", "guaranteed", "maximum loss" and "safe" used as a
  claim (the product name "Safe", capitalized, and identifiers are allowed). It also checks that the
  preferred terms ("authorized input", "matches preset", "unknown", "inconclusive", "verified
  bounded role") are spelled as in `CLAUDE.md` where they occur. Any hit found is fixed in the same
  subtask. Done when the test passes and the initial hits (if any) are listed under Result.
  Verify: `cd app && npx vitest run test/wording.test.ts`.
- **16.2 Half-built review:** run the browser suite at desktop and mobile width, open every state
  (front page, recorded example, bad address, wrong network, RPC timeout, inconclusive, revocation,
  drift) and list anything visible that is unfinished, misleading or unlabelled (for example a link
  without a target, a level label missing, text cut off on mobile). Fix each item within the
  freeze; anything that would need a feature is listed for the builder instead of fixed.
  Done when the list is in Result with each item marked fixed or left for the builder, and the
  screenshots are in `app/e2e/screenshots/`. Verify: `cd app && npm run e2e -- --trace off`.
- **16.3 Five-second test (builder):** Claude Code adds a three-question script to this spec
  (what does this check, how much can the agent spend, what was verified). The builder shows the
  front page and the inspector to one other person and records their answers here. Claude Code does
  not mark this done. Done when the builder has recorded the answers and any fix they need is made
  within the freeze.
- **16.4 Checks:** typecheck, app tests, build, `check-bundle`, browser suite. Done when all pass.
  Verify: `cd app && npm run typecheck && npm test && npm run build && npm run check-bundle`.
- **16.5 Record and mirror:** `AI-USE.md` row, issue #16 checklist, Notion task, PR. Done when the PR
  is open; the builder reviews and merges.

## Result

To be filled in as subtasks complete.
