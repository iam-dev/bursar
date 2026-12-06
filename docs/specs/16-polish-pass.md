# Spec #16: polish pass

Sun 6 December 2026. Issue [#16](https://github.com/iam-dev/bursar/issues/16). **Status: approved by
the builder with amendments F1 to F3, 6 December 2026 (about 03:25).** P0, execution order 20.
Branch `task/16-polish` from `main` (`8cd26e9`). Timebox: **one hour** (builder). Feature freeze applies: polish changes wording, layout, labels and
visibility only. It adds no feature, control, route or dependency. No public transaction is
authorized.

## Done when (Notion)

One other person understands the screen in five seconds; wording check done; nothing half-built is
visible.

## Amendments (builder)

- **F1** Preserve the established interface terminology, including "Verified within scope". Do not
  replace it with "verified bounded role". The wording test distinguishes prohibited claims from
  legitimate limitations ("not a guarantee", "does not certify ... secure") and product names
  ("Safe").
- **F2** Preserve historical evidence and committed screenshots. Fresh browser runs write to scratch
  storage where practical; committed files under `app/e2e/screenshots/` are restored if a run
  rewrites them.
- **F3** Fix actual wording, readability and usability defects only. No redesign, no new controls, no
  change to verification.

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
  claim (the product name "Safe", capitalized, and identifiers are allowed; a negated limitation
  such as "not a guarantee" is allowed, F1). Established terms, including "Verified within scope",
  are left as they are (F1). Any real hit found is fixed in the same subtask. Done when the test passes and the initial hits (if any) are listed under Result.
  Verify: `cd app && npx vitest run test/wording.test.ts`.
- **16.2 Half-built review:** run the browser suite at desktop and mobile width, open every state
  (front page, recorded example, bad address, wrong network, RPC timeout, inconclusive, revocation,
  drift) and list anything visible that is unfinished, misleading or unlabelled (for example a link
  without a target, a level label missing, text cut off on mobile). Fix each item within the
  freeze; anything that would need a feature is listed for the builder instead of fixed.
  Done when the list is in Result with each item marked fixed or left for the builder. Fresh
  screenshots go to scratch storage; committed screenshots stay unchanged (F2).
  Verify: `cd app && npm run e2e`, then `git status app/e2e/screenshots` is clean except for the
  local block hash in the three live shots. (Corrected 6 Dec: the original `npm run e2e -- --trace off`
  is invalid, because Vitest rejects `--trace`; see `docs/spikes/16-checks.txt`.)
- **16.3 Five-second test (builder):** Claude Code adds a three-question script to this spec
  (what does this check, how much can the agent spend, what was verified). The builder shows the
  front page and the inspector to one other person and records their answers here. Claude Code does
  not mark this done; it stays open until the builder runs it. Done when the builder has recorded the answers and any fix they need is made
  within the freeze.

  **Script (16.3).** Open the public front page, then the recorded example (`#/inspect/example`).
  Show each for five seconds, hide it, and ask:
  1. What does this tool check?
  2. How much can the agent spend?
  3. What has been verified, and what has not?

  Understood when the answers name, in any words: the agent's permission on a Safe; 0.05 WETH of
  authorized input in total; one role at one block, from a recorded local fork, not a live or
  wallet-wide check. Record each answer and anything they misread below.

  | Question | Answer (builder records) | Understood? |
  | --- | --- | --- |
  | 1 | | |
  | 2 | | |
  | 3 | | |

- **16.4 Checks:** typecheck, app tests, build, `check-bundle`, browser suite. Done when all pass.
  Verify: `cd app && npm run typecheck && npm test && npm run build && npm run check-bundle`.
- **16.5 Record and mirror:** `AI-USE.md` row, issue #16 checklist, Notion task, a focused PR. Done
  when the PR is open; the builder reviews and merges.
- **16.6 CSS class collision (builder, 6 Dec, review of PR #62):** rename the front-page
  `EvidencePanel` class to `recorded-evidence` and its selectors; keep the inspector's `.evidence`
  rules unchanged; add a regression test for the distinct classes; rerun the 8 inspector and 17
  hero browser tests; regenerate the inspector screenshots; confirm the front-page hero and panel
  are visually unchanged and that the video's `ScreenPan` sizes, crops and highlights still fit the
  screenshots. No other change. Done when all of that holds and CI passes.
  Verify: `cd app && npx vitest run test/evidence-classes.test.tsx && npm run e2e && npm run e2e:hero`;
  screenshot sizes equal the `imageWidth`/`imageHeight` values in `video/src/scenes/`.

## Result

### 16.1 Wording check

`app/test/wording.test.ts`: rendered `/`, `#/inspect` and `#/inspect/example` (raw JSON evidence in
`<pre>`/`<code>` left out: identifiers such as `"safe"`), prose string literals in `app/src` and
`mcp/src`, and `app/index.html`. No prohibited claim found. The only near hit is the stated
limitation "Bursar does not certify wallet security or protect against trading losses", which is
allowed (negated, F1). "Verified within scope" and the other established terms are unchanged.

### 16.2 Half-built review

Production build served locally (`vite preview`), Chromium at 1280×900 and 390×844 with reduced
motion: front page, empty inspector, recorded example (all `<details>` open), bad address. Checked
for links without a target, disabled controls, horizontal overflow and console errors: none.
Screenshots in scratch storage only (F2); `app/e2e/screenshots/` unchanged.

| # | Finding | Action |
| --- | --- | --- |
| 1 | Each control read "Expected: expected rejection. rejected by Roles …": a sentence starting in lower case, and the authorized swap's line had no final full stop | Fixed (display only): the recorded cause is shown with a capital and a full stop; its words and the records are unchanged (`sentence()` in `app/src/components/Controls.tsx`, unit-tested) |
| 2 | On mobile, "Recorded cases" links that wrap were centred and the bullet sat on the last line | Fixed: `button.link` aligns left and to the top (`app/src/styles.css`) |
| 3 | The front page shows the evidence label twice: inside the hero video and as the caption below it | Left for the builder: the caption is the accessible label (#55 F1/F3) and the video is a rendered asset; changing either is a #55 design choice |
| 4 | "Evidence and scope: 14 checks, 0 reasons, 0 warnings": "reasons" (reasons for a mismatch or unknown) may not be clear at a glance | Left for the builder: a terminology change, not a defect (F1) |

Wrong network, RPC timeout and inconclusive states are covered by the unit and component tests
(`app/test/states.test.tsx`), which pass. The anvil-backed browser suite (`npm run e2e`) was **not
run** in this session: Foundry (anvil) is not installed in this container. Its assertions do not
cover the changed control text (only the separate revocation line), so no change to it is expected;
the builder can run it with `cd app && npm run e2e` (corrected 6 Dec; it has since run: 8/8, see
`docs/spikes/16-checks.txt`).
