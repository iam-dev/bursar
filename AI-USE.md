# AI use in Bursar

ETHGlobal asks entrants to document AI assistance. This file records where AI tools were used,
what they produced, and what the builder decided.

- **Pre-kickoff record:** November 2026 up to kickoff on **3 December 2026, 18:00 Netherlands time**.
  Planning, research and branding only. No project code was written before kickoff.
- **Build log:** everything from kickoff on, one row per AI session, with Netherlands times.
  Commit times in the git history can be used to check it.

Tools used: **ChatGPT (OpenAI)** and **Claude (Anthropic)**, including Claude with the Notion
connector and Claude Code. All decisions on scope, direction and wording were made by the builder.
AI output was reviewed before it was kept.

Notion sources: [project home](https://app.notion.com/p/4231bb1b70ea802d9615e864dc11ec13) ·
[Execution plan](https://app.notion.com/p/4231bb1b70ea8140876df2b74dc80483) ·
[Task List](https://app.notion.com/p/4231bb1b70ea80bdb847ce51b50f6e3c)

## Pre-kickoff record (before 3 Dec 2026, 18:00)

| # | Area | What AI did | Tool(s) | Where it lives |
| --- | --- | --- | --- | --- |
| 1 | Idea validation | Challenged and validated the core idea: verifying an agent's financial permissions on Safe + Zodiac Roles | ChatGPT, Claude | [Project home](https://app.notion.com/p/4231bb1b70ea802d9615e864dc11ec13) |
| 2 | Cross-model review | Used several models to review and validate the idea against each other | ChatGPT, Claude | Review records below |
| 3 | Project management | Built the task list (execution order, priority, "done when" criteria), and set up scheduled tasks and reminders for each event | Claude | [Task List](https://app.notion.com/p/4231bb1b70ea80bdb847ce51b50f6e3c); Reminder schedule |
| 4 | Execution planning | Drafted the execution plan (judging evidence, definition of done, phases, cut order, video outline, submission checklist), then reviewed it | Claude, ChatGPT | [Execution plan](https://app.notion.com/p/4231bb1b70ea8140876df2b74dc80483) |
| 5 | Competitive analysis (SWOT) | Research pass on past ETHGlobal projects, finalists and partner prizes; analysis of overlap with Zodiac | Claude | [Bursar vs. the field](https://app.notion.com/p/4231bb1b70ea8170a4aec41118f354a8) |
| 6 | Brand and marketing strategy | v0.1 drafted by ChatGPT; v0.2 revised by ChatGPT after a Claude review; v0.3 and v0.4 revised after further review | ChatGPT, Claude | [Brand Strategy v0.4](https://app.notion.com/p/4231bb1b70ea819eb9d1c4339acc35da) |
| 7 | Visual brand guide | Proposed palette, typography, wordmark rules and evidence-state colours | ChatGPT, Claude | [Visual Brand Guide](https://app.notion.com/p/4231bb1b70ea819da1bdfb7e48eea1f2) |
| 8 | Step-by-step review | Each planning step was reviewed by ChatGPT and/or Claude | ChatGPT, Claude | Review records below |
| 9 | Overall project review | Independent end-to-end review of the project and its readiness | ChatGPT | Independent Project Review, Full Visual Edition |
| 10 | AI-generated logo and poster | The retired v0.3 shield-and-treasury logo is described on the board as "AI-generated"; a brand poster was made alongside it | Not recorded (to confirm) | Visual Brand Guide, "Retired concepts" |
| 11 | Wordmark and brand-guide artwork | HTML artwork for the wordmark banner and the brand guide (`bursar-wordmark-banner.html`, `bursar-wordmark-guide-v04.html`). *Unconfirmed*: assumed AI-generated; the builder to confirm | To confirm | Project home; Visual Brand Guide |
| 12 | Web research and fact checks | Zodiac documentation checked (26 Nov), partner prize texts read and summarised (2 Dec), kickoff time looked up and converted to Netherlands time | Claude | Competitive analysis; Task List evidence |
| 13 | Copywriting | Home page copy, headline, tagline and the 25- and 50-word reusable descriptions | ChatGPT, Claude | Project home; Brand Strategy section 12 |
| 14 | Marketing review | Outsider-perspective marketing review and a review of brand strategy v0.1 | ChatGPT, Claude | Review records below |

Items 10 to 14 were found on the Notion board after the builder's first list and are awaiting the
builder's confirmation.

### Pre-kickoff review records (kept for accountability)

- ChatGPT — Standalone Project & Task List Review — 2026-11-26
- ChatGPT — Review 02 · Standalone Project Readiness — 2026-11-26
- ChatGPT — Marketing Review · Outsider Perspective — 2026-11-26
- Review — Marketing Review & Brand Strategy v0.1 — 2026-11-26
- ChatGPT — Independent Project Review · Full Visual Edition — 2026-11-26

## Pre-kickoff branding work: disclosure

All branding below was created before kickoff, with AI assistance, and must be disclosed to
ETHGlobal. Per the Brand Strategy, organizer guidance is needed before any of it is used in the
competition.

**Retired (v0.3, not for use; kept only for traceability):**
- Shield-and-bank / shield-and-treasury logo concept (described on the board as AI-generated)
- Brand poster (`Bursar_merkengids_poster.png`) and the classic-shield logo image (`Bursar-logo_met_klassiek_schild.png`)
- The v0.3 visual identity guide built on that logo (symbolism, lockups, applications)

**Current (v0.4, proposed, wordmark-first):**
- Wordmark "Bursar" in Inter Semibold, no standalone symbol
- Colour palette (Treasury Navy, Ink, Paper, Mist, Slate, Signal Blue) and evidence-state colours
- Typography (Inter, IBM Plex Mono) and usage rules
- Wordmark banner and brand-guide HTML artwork
- Brand strategy, category, headline, tagline ("Verify before you delegate") and reusable descriptions

## Disclosure status

- [ ] Earlier conceptual, planning and branding work (retired and current, listed above) disclosed
      to ETHGlobal. Not yet done as of this file's last update.
- [ ] ETHGlobal's answer on Classic track eligibility received and recorded. Not yet received.

## Build log (from kickoff, 3 Dec 2026 18:00)

One row per AI session: time (Netherlands), tool, what AI generated or changed, files touched.
The README's AI-use disclosure is built from this table.

| When (NL time, 3 Dec unless dated) | Tool | What AI did | Files |
| --- | --- | --- | --- |
| 18:49 – 18:51 | Claude (Claude Code, Notion connector) | Read the Notion board (home, Execution plan, Task List) and drafted the Claude Code context file and the env template; answered which environment variables are needed | `CLAUDE.md`, `.env.example` |
| 18:56 – 18:58 | Claude (Claude Code, Notion connector) | Drafted this AI-use file from the builder's list, and checked the Notion board for AI use not on that list (items 10 to 14) | `AI-USE.md` |
| 19:11 | Claude (Claude Code) | Committed the three files to branch `docs/claude-code-setup` and opened PR #1 | `CLAUDE.md`, `AI-USE.md`, `.env.example` |
| ~19:18 | ChatGPT | Independent review of PR #1 against the Notion documentation: "request changes", 8.5/10. Findings: missing kickoff eligibility gate (P1); AI-use timeline and empty build log, `NEXT_PUBLIC_` RPC exposure, missing Uniswap exit condition, evidence classification not explicit (P2); missing end-of-Phase-1 decision point (P3); missing partner-prize selection requirement | Review of PR #1 (no files changed) |
| 19:19 – 19:20 | Claude (Claude Code) | Revised PR #1 per the builder's 8-point instruction based on that review: restored the kickoff gate, Uniswap exit condition and Phase 1 decision point; added the evidence classification, Notion links and partner-prize requirement; corrected this timeline; expanded the branding disclosure; added the public RPC warning | `CLAUDE.md`, `AI-USE.md`, `.env.example` |
| before 22:48 | ChatGPT | Originality and competitive research on ETHGlobal and other hackathon submissions (Leash, Mandate Agents, Reckon, Breakglass, allowance.eth, Proof of Spend, Handler, Capsule, UniClaw and others), plus overlap with Zodiac's own tooling and key challenge. Finding: similar ideas exist, no exact equivalent found; UniClaw (Safe + Zodiac Roles + Uniswap) is the closest technical overlap | Research only (no files changed) |
| before 22:48 | ChatGPT | Drafted the product rationale `WHY-BURSAR.md` from the project discussion and recreated two diagrams as SVG illustrations. Illustrative only: all prototype values are fictional; no implementation or live tests | `docs/WHY-BURSAR.md`, `docs/assets/where-bursar-fits.svg`, `docs/assets/illustrative-prototype.svg` |
| 22:50 – 22:52 | Claude (Claude Code) | Committed the ChatGPT-drafted files unchanged (byte-identical to the uploads) to branch `docs/why-bursar`, added these build-log rows, and opened a PR | `docs/WHY-BURSAR.md`, `docs/assets/*.svg`, `AI-USE.md` |
| before 22:57 | ChatGPT | Drafted a new `README.md` (product positioning, both diagrams side by side, three-evidence table, limitations, documentation table) | `README.md` (draft) |
| 22:58 – 23:00 | Claude (Claude Code) | Committed that README draft to branch `docs/readme` with the builder's accepted fixes: removed escape artifacts, listed development items as unchecked "Planned" boxes, linked the documentation table and license; added these build-log rows; opened a PR | `README.md`, `AI-USE.md` |
| 23:33 – 23:39 | Claude (Claude Code, Notion connector) | Read the Notion Task List and Execution plan; after the builder approved the list, created GitHub milestones 1 to 4 (one per build phase, with gates), labels P0/P2, and issues #4 to #19 mirroring every code or repository task, each linked to its Notion task with its "done when" text | GitHub milestones and issues (no files changed) |
| before 23:41 | ChatGPT | Independent review of the milestones and issues against Notion: 8.5/10 planning quality. Findings: three P0 tasks not mirrored (kickoff gate, video, submission); exit gates and target dates not explicit; Phase 1 fixture vs Phase 2 preset unclear; acceptance criteria to tighten on #5 to #11, #14, #15; #18 too generic; agent loop should start earlier in Phase 3 | Review only (no files changed) |
| 23:42 – 23:50 | Claude (Claude Code) | Applied that review at the builder's request: created issues #20 to #22 (kickoff gate, video, submission) from their Notion tasks; wrote exit gates and target dates into the four milestones; added the review's criteria, dependencies and fixture-vs-preset notes to #5 to #11, #14 and #15, each marked as review additions; listed the Uniswap deliverables from the Execution plan in #18; added these log rows. Notion priorities and scope unchanged | GitHub milestones and issues; `AI-USE.md` |
| 4 Dec, before 01:14 | ChatGPT | Strategic review of the 3 Dec originality research ("verifier with an agent demonstration, not an agent with a verification feature"); drafted a CLAUDE.md section and Notion text. Per the Notion pages, recorded the dated "Originality & competitive research update" section and status line on the project home and the "Competitive validation" Phase 1 subsection in the Execution plan. The 25 Nov competitive analysis page was left unchanged | Notion project home and Execution plan (no repository files) |
| 4 Dec, 01:14 – 01:25 | Claude (Claude Code, Notion connector) | Read the updated Notion pages and the Task List (no Notion edits); rechecked the UniClaw showcase page (Safe, Zodiac Roles Modifier, `exactInputSingle`-only Uniswap permission, AI agent; it configures and enforces, it does not verify existing configurations); added the "Competitive differentiation and product priorities" section to `CLAUDE.md` from the ChatGPT draft, labelling competitors other than UniClaw and Zodiac as unverified leads; added these log rows; opened a docs-only PR. README, WHY-BURSAR.md, brand, stack, deadlines, scope and cut order unchanged | `CLAUDE.md`, `AI-USE.md` |
| 4 Dec, before 01:31 | Not recorded (to confirm) | Revised illustrative prototype SVG supplied by the builder (Inspect, Test, Understand; six fictional controls including one inconclusive; overall "Not verified"). All values fictional | `docs/assets/illustrative-prototype-v2.svg` |
| 4 Dec, 01:31 – 01:36 | Claude (Claude Code) | Committed that SVG unchanged (byte-identical; checked for scripts and external links: none) as a new file and pointed the README's "Where Bursar fits" image at it, keeping the side-by-side layout and the "fictional" caption. The earlier SVG stays for `WHY-BURSAR.md`, which is unchanged | `README.md`, `docs/assets/illustrative-prototype-v2.svg`, `AI-USE.md` |
| 4 Dec, 07:22 – 07:28 | Claude (Claude Code) | Fixed the README "Where Bursar fits" layout after the builder's review screenshot: the two images were bottom-aligned with a gap above the shorter diagram; they now sit in a two-cell table, top-aligned. Images, caption and text unchanged | `README.md`, `AI-USE.md` |
| 4 Dec, 07:40 – 08:05 | Claude (Claude Code, Notion connector) | Kickoff gate evidence: read the Notion gate task, Task List, Execution plan, partner-track and Answers pages (no Notion edits); compiled `docs/kickoff-gate.md` with evidence per item, the three-way tick mismatch (gate task, Execution plan, issue #20) and the working window; ticked nothing on the builder's behalf. Tried to read the official ETHGlobal pages: blocked by the session network, then by a Cloudflare bot check after the builder's environment allowed `ethglobal.com`; not bypassed. Installed Foundry 1.5.1 in the cloud session (setup only). Commented on issue #20 | `docs/kickoff-gate.md`, `AI-USE.md`; issue #20 comment |
| 4 Dec, 08:05 – 08:40 | Claude (Claude Code) | Transcribed a Uniswap stack video for the builder (scratch only, not committed). Updated `docs/kickoff-gate.md` from the ETHGlobal prizes page the builder pasted from their own browser: deadline re-confirmed, solo/Classic track/ETH stake confirmed, Uniswap prize text re-read (no network restriction), judging schedule added (live round Mon 7 Dec 18:00). No personal or session data from the paste was recorded. Ticked nothing on the builder's behalf | `docs/kickoff-gate.md`, `AI-USE.md` |
| 4 Dec, 08:40 – 09:05 | Claude (Claude Code, Notion connector) | Saved the Base mainnet RPC key as a network secret through the secure form (value never seen) and checked it (chain 8453, router code present). Updated the Notion gate task: Evidence property, an Evidence section, and mirrored the builder's item 8 tick from issue #20. Added a status line to issue #20. Synced the tick table in `docs/kickoff-gate.md`. GitHub project board not reachable from this session (repository-scoped access only) | `docs/kickoff-gate.md`, `AI-USE.md`; Notion gate task; issue #20 |
| 4 Dec, 09:05 – 09:15 | Claude (Claude Code, Notion connector) | Recorded the builder's confirmation of gate item 4 (Uniswap track requirements): ticked it in the Notion gate task, Execution plan section 4 and issue #20; mirrored the builder's existing ticks for items 6 and 8 into the Execution plan; updated `docs/kickoff-gate.md` | `docs/kickoff-gate.md`, `AI-USE.md`; Notion; issue #20 |
| 4 Dec, 09:15 – 09:25 | Claude (Claude Code, Notion connector) | Recorded the builder's decision to keep Base (gate item 5) in a new `docs/decisions.md`, with evidence, residual risk and the per-chain-config hedge; ticked item 5 in the Notion gate task, Execution plan and issue #20; closed issue #20 and set the Notion gate task to Done at the builder's direction | `docs/decisions.md`, `docs/kickoff-gate.md`, `AI-USE.md`; Notion; issue #20 |
| 4 Dec, 11:15 – 11:45 | Claude (Claude Code, Notion connector) | Checked the #4 contract addresses on Base (`cast codesize`, WETH/USDC 0.05% pool from the v3 factory). Wrote the #4 spec (`docs/specs/04-router-spike.md`) with eight subtasks, a checkpoint and the fallback rule; added the builder's task-workflow decision (spec first, branch per task, commit per subtask) to `CLAUDE.md` and the Notion Execution plan; mirrored the subtask checklist on the Notion #4 task and issue #4 | `docs/specs/04-router-spike.md`, `CLAUDE.md`, `AI-USE.md`; Notion; issue #4 |
| 4 Dec, 11:45 – 12:20 | Claude (Claude Code) | Applied the builder-approved amendments to the #4 spec (from the ChatGPT review the builder forwarded): read Roles v2.1.1 (`Types`, `Integrity`, `Decoder`, `PermissionChecker`) and Universal Router (`Dispatcher`, `BytesLib`) source to fix the condition tree and review the nested-calldata limitation; added identity checks, exact allowance/approval parameters, independent negative-control state, fallback policy, limits and traceability of the 20 Notion acceptance criteria; clarified `CLAUDE.md` (verification command per subtask, builder merges) | `docs/specs/04-router-spike.md`, `CLAUDE.md`, `AI-USE.md` |
| 4 Dec, 12:20 – 12:40 | Claude (Claude Code) | Implemented spike #4 on `task/4-router-spike`, one commit per subtask: Foundry scaffold (solc 0.8.28 from the official GitHub release, forge-std v1.9.7, fork block 65,890,000), deployed-contract identity tests, Safe + Roles v2.1.1 fixture, minimal Safe/Roles/Permit2 interfaces written from the source, experimental WETH → USDC preset builder, preset application, positive control (passes) and recipient negative control (rejected, decoded). Found and fixed the dynamic `EqualTo` encoding. Wrote `docs/spikes/04-router-spike.md` | `foundry.toml`, `src/`, `test/`, `lib/forge-std`, `docs/spikes/04-router-spike.md`, `docs/specs/04-router-spike.md`, `AI-USE.md` |
| 4 Dec, 12:45 – 13:05 | Claude (Claude Code) | Merge readiness for PR #26 after the builder's implementation review: merged `main` into `task/4-router-spike` (AI-USE.md conflict, both sides kept); verified the solc 0.8.28 binary against the official solc-bin SHA-256; checked both contract addresses in the Roles v2 and Universal Router repositories; reran 24 tests twice from clean on `e915ded` and saved the sanitized output; recorded the builder's router decision in `docs/decisions.md` and the items carried to #5, #6 and #8 | `docs/spikes/`, `docs/specs/04-router-spike.md`, `docs/decisions.md`, `AI-USE.md` |
| 4 Dec, 12:56 | Claude (Claude Code) | After the builder's approval of PR #26: removed the outdated "builder's call" wording on the router from the spike result (the decision is recorded) and refreshed the PR description | `docs/spikes/04-router-spike.md`, `AI-USE.md`; PR #26 |
| 4 Dec, 12:58 | Claude (Claude Code) | Wrote the #5 spec and, after the builder's approval, applied the six review amendments (three expectation types and enforcement layer, per-hop price-floor control, validated differential evidence, launcher-side local-only safeguards, extended evidence record, structured JSON-RPC decoding) | `docs/specs/05-simulation-decoding.md`, `AI-USE.md`; issue #5; Notion |
| 4 Dec, 13:15 – 13:01 | Claude (Claude Code) | #5.1 to #5.3: task branch and baseline; error catalogue (`KnownErrors`) with pinned upstream commits and selector tests; pure classifier (`Classifier`) with three expectation types, enforcement layer, validated differential evidence and non-reverting decoding; 18 unit and fuzz tests. `forge fmt` in #5.2 also reformatted the #4 files (whitespace only) | `src/sim/`, `test/KnownErrors.t.sol`, `test/Classifier.t.sol`, `docs/spikes/05-simulation-decoding.md`, `AI-USE.md` |
| 4 Dec, 13:45 – 13:08 | Claude (Claude Code, Notion connector) | #5.4 to #5.7: fork attribution tests (recipient, per-hop price floor, minimum output, unrelated failure, `shouldRevert`); local-fork deploy script, `simulate.sh` launcher with local-only safeguards and structured JSON-RPC handling, record builder and offline classification script; failure-mode selftest; result document and evidence records. Added `execTransactionWithRoleReturnData` and `transfer` to the interfaces; `fs_permissions` for the two output folders | `test/Attribution.t.sol`, `script/`, `src/interfaces/`, `foundry.toml`, `.gitignore`, `docs/spikes/05-*`, `AI-USE.md`; issue #5; Notion; PR |
| 4 Dec, 13:40 | Claude (Claude Code, Notion connector) | #5.8 review fixes after the builder forwarded an implementation review: downstream rejections need validated differential evidence and matching per-hop arguments; `Error(string)` validated and decoded, generic failures never qualify; fixed `Field` positions replace free byte ranges; stricter JSON-RPC envelope checks and `observedChainId`; Permit2 source pinned; clean-run evidence saved. 58 tests | `src/sim/`, `test/Classifier.t.sol`, `test/Attribution.t.sol`, `script/`, `docs/specs/05-simulation-decoding.md`, `docs/spikes/05-*`, `AI-USE.md`; PR #27; issue #5; Notion |
| 4 Dec, 13:55 | Claude (Claude Code, four review subagents) | #5.9 cleanup pass at the builder's request (`/simplify` on #4 and #5): four read-only review agents (reuse, simplification, efficiency, depth); applied one shared swap calldata builder with its layout, a shared `SpikeParams` library, named Roles statuses, derived `expected` text, a `zeroSafeWeth` flag for the state override, `--no-storage-caching` for local-fork scripts. No behaviour change; 58 tests and both simulator commands re-run from clean | `src/presets/`, `src/sim/`, `test/`, `script/`, `docs/specs/05-simulation-decoding.md`, `docs/spikes/05-*`, `AI-USE.md`; PR #27; issue #5; Notion |
| 4 Dec, 14:56 | Claude (Claude Code, Notion connector) | #28 at the builder's request: issue, spec (amended after a forwarded review) and Notion task for a CI pipeline; `.github/workflows/ci.yml` (push on every branch, pinned runner, Foundry v1.5.1 and action commits, format check, clean build, fork tests, both #5 simulator commands, explicit failure on a missing RPC secret); evidence note `docs/spikes/28-ci-pipeline.md`. First GitHub run failed at the secret check; no green run yet. | Builder set the repository secret and reviews the spec and PR. |
| 4 Dec, 15:45 – 16:00 | Claude (Claude Code, Notion connector) | #6 after the builder approved the spec with eight amendments: SwapRouter02 and cbBTC pinned; four fixed classifier fields; `test/utils/ControlBase.sol` with typed swap builders and a twelve-value state check; 8 call-level, 10 new parameter and 11 structural fork controls; `script/signed-controls.sh` (three controls signed with anvil's public development key on a local fork); result document. One commit (group C) was pushed with a comment that broke compilation and fixed in the next. 92 tests | `src/config/`, `src/sim/Classifier.sol`, `src/presets/`, `script/`, `test/`, `docs/specs/06-fork-controls.md`, `docs/spikes/06-*`, `AI-USE.md`; issue #6; Notion |
