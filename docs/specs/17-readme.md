# Spec #17: README with AI-use disclosure and line links

Sat 5 December 2026. Issue [#17](https://github.com/iam-dev/bursar/issues/17) ("README with AI-use
disclosure and line links"). **Status: approved by the builder with amendments F1 to F3, 5 December 2026 (late evening), review of `0b288fb`; no further approval round.** The builder
authorised `task/17-readme` from current `main` (`7d5cf24`) on 5 December, about 23:10 Netherlands
time. Documentation only; feature freeze stays in effect.

## Intent

Judges spend a few minutes on the README. It must tell them what Bursar does, show what was actually
demonstrated, and let a developer reproduce the evidence. It replaces the current pre-kickoff README,
whose "Development status" lists everything as planned and whose prototype image is fictional.

**Issue #17 "done when":** the README covers what it does, limits, quickstart, reproducible test
commands, AI-use disclosure and links to the lines for each partner; planning notes are in the
repository.

## Rules that bind the README

- Describe the merged implementation on `main`, not the planning documents.
- Keep **local-fork** evidence (Base fork, upstream block 65,890,000) and **public-chain** evidence
  apart. No public-chain evidence exists yet: #9 (public deployment) and #11 (public interface) are
  outstanding, so the README says "pending" there and invents no URL, address or transaction hash.
- Test counts only from a run recorded in 17.1, with the tested commit and fork block next to them.
- Keep the three results separate (configuration match, execution evidence, overall role
  verification).
- Positioning and wording from the accepted competitive validation (`docs/decisions.md`,
  5 December): Bursar builds on Zodiac's permission infrastructure; Safe, Zodiac Roles and Uniswap
  are infrastructure, not originality claims; no "first", no claim that Zodiac lacks inspection,
  comparison or simulation. Never "safe" as a claim, "secure", "guaranteed" or "maximum loss".
- The MCP server is an opt-in pre-flight check by the agent; Zodiac Roles enforces.

## Structure (the builder's, 5 December)

| Section | Content and sources on `main` |
| --- | --- |
| Product introduction | Problem, solution, value; keep the existing title block and tagline |
| Demonstration | Video and public interface links marked "pending" until #21 and #11/#9 exist; real local-fork screenshots from `app/e2e/screenshots/` with that label |
| How it works | Safe holds funds, Zodiac Roles enforces, Uniswap Universal Router 2.1.2 is the supported action, Bursar inspects and tests; the preset (`src/presets/UniswapV3SingleHopPreset.sol`, `docs/presets/uniswap-v3-single-hop.md`) |
| Verification | The three results and the rule for "verified within scope" (`app/src/verification.ts`, inspector `inspector/src/inspect.ts`, classifier `src/sim/Classifier.sol`) |
| Agent integration | `bursar_inspect` and `bursar_test_action` (`mcp/src/server.ts`), the deterministic agent run (`mcp/evidence/agent-transcript-d65a7e4.json`) |
| Quickstart | Clone with submodules, Foundry, Node 20; `forge test` against a Base RPC; inspector, app and mcp commands as run in CI (`.github/workflows/ci.yml`) |
| Evidence | Fork tests, recorded execution controls, revocation and drift replays (`app/src/recorded/`), agent transcripts, spike reports (`docs/spikes/`) |
| Partner integrations | Line links per partner (17.3) |
| Limitations | Supported scope (one preset, one role, demo Safe only for live reads), local fork versus public chain, calldata conditions versus economic outcomes, no wallet-wide assurance |
| AI-use disclosure | Summary of tools and roles from `AI-USE.md`, with a link to it |

## Subtasks

Each ends with at least one commit of its own, prefixed `#17.N:`.

### #17.0 Setup: spec and AI-use row

- **Done when:** this spec and an `AI-USE.md` row are committed on `task/17-readme` and pushed.
- **Verify:** `git log --oneline origin/task/17-readme -1` shows the `#17.0:` commit.

### #17.1 Recorded test run on the README's base commit

- Run every suite CI runs, on the commit the README describes: `forge test` (fork block pinned in the
  tests), `script/simulate.sh` and `--selftest`, inspector, app and mcp tests, and `npm run agent`.
  Record command, pass/fail counts, commit and fork block in `docs/spikes/17-testrun.txt`.
- **Done when:** the file exists with all suites passing, or any failure is recorded and reported to
  the builder before the README states counts.
- **Verify:** `grep -E "passed|failed" docs/spikes/17-testrun.txt`.

### #17.2 README body

- Rewrite `README.md` in the structure above. Add a one-line dated pointer at the top of
  `docs/WHY-BURSAR.md` to the accepted competitive validation in `docs/decisions.md`; the rest of
  that file stays as the dated 3 December rationale.
- Replace "Development status: Planned" with a status
  table: implemented and evidenced on the local fork / pending (#9, #11, #21, #34, #22).
- The fictional prototype image is removed from the README (it stays in `docs/assets/`); real
  local-fork screenshots take its place, labelled.
- Links to `FEEDBACK.md`, `docs/decisions.md`, `docs/specs/`, `docs/WHY-BURSAR.md` and `AI-USE.md`
  ("planning notes are in the repository").
- **Done when:** every section in the table is present and every factual statement points to a file
  on `main` or a recorded run.
- **Verify:** `grep -nE "^## " README.md` lists the sections.

### #17.3 Line links per claim and partner

- Line links are permalinks pinned to one commit SHA (`blob/<sha>/path#Lx-Ly`), so later commits do
  not move them. Planned anchors (exact lines settled while writing):
  - **Uniswap:** router and Permit2 addresses (`src/config/BaseAddresses.sol`), command and path
    conditions in the preset, the swap calldata builder, decoding of router and Permit2 errors
    (`src/sim/KnownErrors.sol`), `FEEDBACK.md`.
  - **Zodiac Roles:** preset application, `execTransactionWithRole` calls, Roles error decoding and
    classification, mastercopy 2.1.1 pin, revocation (`src/presets/RevokeMembership.sol`).
  - **Safe:** Safe 1.4.1 L2 singleton and module checks in the inspector, fixture deployment.
  - **Bursar claims:** exact-match inspection, verification rule, allowance fuzz test, drift and
    revocation tests, MCP tools.
- **Done when:** every link resolves to existing lines that show the claim.
- **Verify:** for each link, `git show <sha>:<path> | sed -n '<x>,<y>p'` shows the cited code
  (checked list recorded in the PR description).

### #17.4 Wording and labelling check

- **Done when:** no prohibited claim; every result is labelled local fork or pending public chain.
- **Verify:** `grep -niE "\bsafe\b|secure|guarantee|maximum loss|first" README.md`, each hit read
  and justified (the product name Safe and the stated limits are expected hits).

### #17.5 AI-use disclosure section

- Summary of which tools did what (Claude Code for most code and documents under the builder's
  review; ChatGPT for reviews and drafts; the builder's decisions), with the pre-kickoff disclosure
  and a link to the full build log.
- **Done when:** the section matches `AI-USE.md` and makes no claim beyond it.
- **Verify:** read against `AI-USE.md` sections "Before kickoff" and "Build log".

### #17.6 Mirror and pull request

- Subtask checklist on issue #17 and its Notion task; PR to `main` for the builder's review.
- **Done when:** the PR is open with CI green; checklists ticked only where "done when" holds.
- **Verify:** `gh api repos/iam-dev/bursar/pulls?head=iam-dev:task/17-readme`.

## Not in scope

- No code, test or interface change. `FEEDBACK.md` is not edited (its submission baseline belongs to
  #18). No prize selection (#18, #22). `docs/WHY-BURSAR.md` is not rewritten.
- Public deployment details, video link and npm instructions are added by later, separate commits
  once #9/#11, #21 and #34 establish them.

## Builder decisions and amendments (5 December 2026, review of `0b288fb`)

1. **Prototype image:** removed from the README, replaced by real local-fork screenshots from
   `app/e2e/screenshots/`, clearly labelled. The illustration stays in `docs/assets/`.
2. **MCP install:** the local `mcp/` package only. No `npx` until #34 is published and tested; #34
   does not delay submission.
3. **`docs/WHY-BURSAR.md`:** kept as dated rationale with a one-line dated pointer to the accepted
   competitive validation (17.2).
4. **Definition of done:** permission drift ticked in the Notion Execution plan, referencing PR #48
   and `app/src/recorded/drift.json`, labelled level C (recorded local fork). Closing issue #15 stays
   with the builder.

- **F1 Versions and network needs:** the README states Node.js 20.19+, Foundry 1.5.1 and the tool
  versions actually used in the 17.1 run, and separates commands that run offline from those that
  need Base RPC access (`BASE_RPC_URL`).
- **F2 Evidence and secrets:** no committed evidence file is changed by the 17.1 run; the agent run
  writes to scratch storage (`BURSAR_AGENT_OUT` outside the repository); `git status` is clean of
  evidence changes afterwards. The test log contains no credentials or private RPC URLs (redacted).
- **F3 AI-use disclosure:** distinguishes pre-kickoff planning and branding from post-kickoff
  implementation; the open disclosure and eligibility checkboxes in `AI-USE.md` are flagged for the
  builder's confirmation; no claim of organizer approval.

PR #51 merged; `main` is incorporated by merge, without rebase.
