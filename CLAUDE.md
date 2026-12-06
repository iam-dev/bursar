# Bursar: context for Claude Code

Bursar is a solo entry for **ETHGlobal Agentic Markets** (3 to 6 December 2026; judging continues
after the deadline). It is a verifier
for autonomous agents' financial permissions: given a Safe on Base with a Zodiac Roles
configuration, it **inspects** what the agent's role authorizes, **tests** whether the restrictions
hold, and shows what is **verified, inconclusive or unsupported**.

Stack: **Safe** (treasury/smart account) + **Zodiac Roles** (permission config and enforcement) +
**Bursar** (inspection of one supported role and execution tests of it; execution tests on a local
Base fork; the demo Safe is deployed on Base mainnet (#9, 6 December,
`docs/deployments/base-mainnet.md`) as configuration evidence only, with no swap sent there). Swap integration:
**Uniswap**. Network: **Base**. Bursar complements Zodiac; it does not replace it.

Source of truth for scope and tasks: the Notion workspace "Bursar". Scope is frozen. Do not add
features that are not on the task list, and do not mark a task, gate or confirmation as done
unless the builder has recorded it.

| Source | Link |
| --- | --- |
| Project home (key dates, operational checklist) | https://app.notion.com/p/4231bb1b70ea802d9615e864dc11ec13 |
| Execution plan (gates, phases, cut order, submission) | https://app.notion.com/p/4231bb1b70ea8140876df2b74dc80483 |
| Task List (execution order, "done when" criteria) | https://app.notion.com/p/4231bb1b70ea80bdb847ce51b50f6e3c |
| Competitive analysis (Zodiac overlap, partner prizes) | https://app.notion.com/p/4231bb1b70ea8170a4aec41118f354a8 |
| Brand Strategy & Identity Guidelines v0.4 (wording) | https://app.notion.com/p/4231bb1b70ea819eb9d1c4339acc35da |
| Visual Brand Guide (palette, evidence-state colours) | https://app.notion.com/p/4231bb1b70ea819da1bdfb7e48eea1f2 |

## Competitive differentiation and product priorities

**Bursar is a financial permission verifier with an agent demonstration, not a financial agent
with a verification feature.**

Research on 3 December 2026 (summarised on the Notion project home, "Originality & competitive
research update", 4 December; the 25 November competitive analysis is kept unchanged as a
historical record) found two overlaps that matter:

- [UniClaw](https://ethglobal.com/showcase/uniclaw-4r2mh) (ETHGlobal HackMoney 2026): Safe, Zodiac
  Roles and narrowly scoped Uniswap swaps for an AI agent. The stack is not an originality claim;
  a restricted agent swap shows feasibility, not differentiation.
- [Zodiac](https://docs.zodiac.eco/developers/roles): already builds, compares, applies and
  simulates permissions, with testing guidance. Bursar has to add workflow value on top of it.

Other entries named in that research (Leash, Mandate Agents, Breakglass, Reckon, Cypher Brain,
HIR and others) are unverified leads. Do not make detailed claims about them.

Product rules:

- The agent demonstrates delegated authority; it is not the product. Keep it minimal.
- Safe, Zodiac Roles and Uniswap are infrastructure, not originality claims.
- Never claim Zodiac lacks inspection, comparison or simulation, or that Bursar is the first of its kind.
- Do not add features or integrations in response to competitors. Scope stays frozen.

Within the existing scope, weigh effort in this order: inspection of a supported deployed role;
exact-match configuration verification; reproducible positive and negative controls; decoded,
attributable outcomes; explicit unknown and inconclusive states; permission drift; revocation and
re-verification. Agent sophistication comes after all of these. This is a priority for effort,
not a change to the phases, gates or cut order below.

**Phase 1 competitive validation** (added to the Execution plan on 4 December): alongside the
technical gate, compare the planned workflow with Zodiac's tooling and UniClaw. Record concrete
added workflow value and unresolved overlap in `docs/decisions.md`. Escalate material overlap to
the builder before any scope change; do not decide it on the builder's behalf. Done: accepted for
the hackathon scope on 5 December (`docs/decisions.md`).

## Hard deadlines (Netherlands time, Europe/Amsterdam)

- Hacking started: Thu 3 Dec 18:00
- Feedback session: Fri 4 Dec 19:00 to 21:00 (aim to have phase 1 working by then)
- Internal submission target: **Sun 6 Dec 16:00**
- Official deadline: Sun 6 Dec 18:00

About 30 working hours in total. When time runs short, follow the cut order below; never extend scope.

## Rules that can disqualify the entry

- **Commit at least hourly.** Small, honest commits with clear messages. A missing history can mean disqualification.
- All code is written after kickoff, in this repository. Do not import code or assets made before kickoff.
- Keep the **AI-use log** (`AI-USE.md`, "Build log" table): append one row per session saying what Claude
  generated or changed. The README's AI-use disclosure is built from it.
- Planning notes, specs and prompts go in the repository (`docs/`).

## Phase 0: kickoff gate (first hour, before any feature work)

From Execution plan section 4. Establish what a valid entry is before committing to a router or
integration. Do not start Phase 1 feature work until the builder has worked through this list.
Do not assume or invent any answer: an item is done only when the builder records the answer
(in `docs/kickoff-gate.md` or the Notion task "Kickoff gate: first-hour compliance check").

Status: all eight items were recorded as done by the builder on 4 December
(`docs/kickoff-gate.md`).

- [x] Classic track eligibility confirmed by ETHGlobal, given the disclosed pre-kickoff planning and branding work
- [x] Official deadline confirmed and the real working window calculated
- [x] Solo participation confirmed
- [x] Uniswap track requirements read: API, router version, required files and forms
- [x] Accepted deployment networks checked
- [x] Repository created at kickoff; commit history starts here
- [x] AI-use log started (`AI-USE.md`), so attribution is recorded as work happens
- [x] Video and judging requirements re-read

Disclosure of the earlier conceptual, planning and branding work to ETHGlobal: done, and Classic
track eligibility confirmed (recorded 4 December, confirmed again by the builder on 6 December;
`AI-USE.md`, `docs/decisions.md`). This is not organizer approval of any specific pre-kickoff
artwork; that stays open until the builder records it.

## Build phases and gates

Do not start a phase until the previous gate passes.

| Phase | Hours | Work | Gate |
| --- | --- | --- | --- |
| 1. Prove it | 0 to 7 | Uniswap router vs Roles conditions spike; read-only simulation spike; revert-reason decoding; fork tests for positive and negative controls | A valid swap succeeds and the attacks revert for the right reasons |
| 2. Core | 7 to 16 | Uniswap preset with owner-held approvals; fuzz test on cumulative allowance; deploy the demo Safe + Roles; inspector logic | Inspector returns "matches preset" on the demo Safe and "unknown" on a modified one |
| 3. Product | 16 to 24 | Single screen; live simulation results; revocation flow; minimal agent loop; before-and-after replay; permission drift | End-to-end demo runs twice without manual fixes |
| 4. Submit | 24 to 30 | Feature freeze; README; partner requirements; video; submission | Submitted by 16:00 Sunday |

Router fallback: if the Uniswap API route fails by hour 4, check the fallback against the Uniswap
track rules, then switch to the single-swap router (any part of the Uniswap stack, v2/v3/v4,
qualifies for the prize; the API is not required, per the prize text checked 2 December).
Decided 4 December: Universal Router 2.1.2, command `0x00`; the fallback was not needed
(`docs/decisions.md`).

**Uniswap exit condition:** if no qualifying Uniswap route fits the frozen scope, aim for general
judging only, record that decision in `docs/decisions.md`, and do not spend a day forcing the
integration.

**End-of-Phase-1 decision point:** at the end of Phase 1, the builder decides whether live
simulation on arbitrary (pasted) Safes stays in scope. It is the most original part and the first
substantial thing to go. Record the decision in `docs/decisions.md`; do not make it on the
builder's behalf. Decided 4 December: pasted Safes dropped for the MVP; live reads on the demo Safe
(`docs/decisions.md`).

## Definition of done (every item needs a passing test or visible evidence)

- Positive control: an authorized swap by the agent succeeds.
- Policy verification: the live configuration matches the preset **exactly**.
- Negative controls: transfer, changed recipient, over-allowance, `approve`, and unapproved-token
  attempts, signed with the agent key, revert for the relevant restriction, with the revert reason
  decoded. Unexplained failures are shown as **inconclusive**, never as passes.
- Cumulative allowance: a fuzz test shows sequential spending cannot exceed the allowance,
  including after a refill and after a failed execution.
- Approval security: the agent role cannot call `approve` or expand token approvals (approvals are owner-held).
- Unknown handling: unsupported configurations and inconclusive results never receive assurance.
- Permission drift: changing the onchain configuration changes the result.
- Revocation: a previously authorized swap fails after the role is revoked.
- Scope of claim: name the inspected role and the block number read; check alternative authority
  paths where supported (Safe owners, enabled modules); list other roles and unsupported paths as
  outside the verified scope. Never present role-specific verification as wallet-wide assurance.

## Evidence classification: three separate results

Configuration matching and execution testing are separate findings. Neither implies the other,
and the code, UI and README must keep them apart.

| Result | Question | Possible outcomes |
| --- | --- | --- |
| 1. Configuration match | Does the live role configuration, read at a stated block, match the supported preset exactly? | matches preset / permission mismatch / unknown (unsupported or unreadable) |
| 2. Execution-test evidence | For each positive and negative control, what happened when simulated or executed from the agent address? | authorized action succeeded / expected rejection (reason decoded and established) / unexpected success / inconclusive (cause not established) |
| 3. Overall role verification | Is this inspected role a "verified bounded role"? | verified within scope / not verified |

Overall role verification is "verified within scope" **only** when result 1 is "matches preset",
every required test in result 2 has the expected outcome with an established reason, and the
scope-of-claim checks are done. Any mismatch, unknown, unexpected success, inconclusive or missing
evidence means "not verified". A matching configuration alone, or passing tests alone, never
produces a verified result.

## Preset requirements (Uniswap)

The preset restricts target, function, operation type (no delegatecall), token pair, recipient
(must be the Safe) and input allowance. No overlapping unrestricted grant may exist for the same
function. Document the preset so it can be reused and compared byte-for-byte by the inspector.

## Task workflow (builder decision, 4 December 2026)

- **Spec first.** Before work starts on a task, write a short spec in `docs/specs/<issue>-<slug>.md`
  that splits the task into numbered subtasks (`#<issue>.1`, `#<issue>.2`, ...), each with a
  "done when" and a verification command, setup subtasks included. The builder approves the spec
  before work begins.
- **One branch per task**, named `task/<issue>-<slug>` (for example `task/4-router-spike`). In a
  cloud session, Claude Code pushes to a task branch only when the builder has allowed it there.
- **Commits per subtask.** Every subtask ends with at least one commit of its own, message prefixed
  with the subtask number (for example `#4.3: deploy Safe and Roles fixture on the fork`). Do not
  combine subtasks in one commit. The hourly-commit rule still applies.
- **Mirror the subtasks.** The subtask checklist goes on the GitHub issue and the Notion task; tick a
  subtask only when its "done when" holds. A pull request ends the implementation; it is not
  acceptance. The builder reviews the evidence, merges and closes the issue; Claude Code does not
  merge to main.
- **Keep `FEEDBACK.md` current (builder request, 4 December 2026).** When a task changes the
  Uniswap integration (router or version, commands, preset conditions on the swap, Permit2 handling,
  decoding of Uniswap or Permit2 errors) or produces a new Uniswap-specific finding, the task's spec
  includes a subtask to update `FEEDBACK.md`. That subtask states the finding, links the file, test
  or record that shows it. Keep it light: update the affected section, not the whole document.
  - **Scope:** Uniswap-specific findings, and cross-integration findings (Uniswap or Permit2 together
    with Zodiac Roles or Safe) where they matter to Uniswap developers. A finding about Roles or
    Safe alone does not go in.
  - **Numbers:** change a test count only from a new, successful, recorded test run, and state the
    tested commit and fork block next to it.
  - **Wording:** only what was observed in this repository; no invented experience. A
    documentation gap is "not found during our integration work", not "does not exist".
  - **Submission baseline:** when the builder submits the Uniswap Developer Feedback Form, record the
    submitted URL, the commit SHA of `FEEDBACK.md` and the confirmation on issue #18 and its Notion
    task. A later change is compared with that baseline; tell the builder, who decides whether it
    is merged, because the form links the file on `main`.
  This rule adds no features and does not change scope.

## Engineering conventions

- **Contracts and tests: Foundry.** Fork tests run against Base (`forge test --fork-url $BASE_RPC_URL`).
  Pin a fork block in tests so results are reproducible.
- Simulations for the positive control and all attacks read **the same block**; always show that block number.
- Tell permission reverts apart from unrelated failures (decode Roles errors; anything else is inconclusive).
- Front end: one screen answering "what can my agent do, how much, and what was verified". Plain
  words first, evidence behind an expand. Needs an example-address button and clear states for
  loading, wrong network, bad address, slow RPC timeout and inconclusive results.
  Implemented in `app/` with React 19, Vite, TypeScript and viem (chosen 5 December,
  `docs/decisions.md`).
- Minimal agent loop: the agent decides whether to trade and makes one legitimate swap inside its
  role. Budget about three hours. Implemented as a deterministic, goal-driven rule with no
  language model, through the MCP server in `mcp/`.
- README must link to the exact lines that implement each claim and each partner integration.

## Wording rules (UI, README, video)

- Use: "authorized input", "verified bounded role", "matches preset", "unknown", "inconclusive".
- Never use: "safe" (as a claim), "secure", "guaranteed", "maximum loss".
- Bursar does not certify wallet security or protect against trading losses. Unsupported
  configurations remain unverified. Say so plainly.

## Cut order when time runs short (cut from the top)

1. ENS, result export, multiple roles (optional P2). ENS cut and export and multiple roles deferred
   on 6 December (`docs/decisions.md`).
2. Live simulation, one level at a time: A) live on a pasted Safe, B) live on the demo Safe only,
   C) recorded fork-test results. Always label which level is shown.
3. Elaborate before-and-after presentation (keep a plain version)
4. Permission drift in the live demo (show it through fork tests instead)
5. Minimal agent loop, last resort only

**Never cut:** positive and negative controls, exact-match verification, unknown handling, a
working deployment, the video.

The end-of-Phase-1 decision point above (arbitrary-Safe simulation) is taken before this cut order
is needed; whatever level is kept, label it in the interface.

## Submission requirements

- Public repository with steady commit history and planning notes.
- README: what it does, limits, quickstart, reproducible test commands, AI-use disclosure, line links per partner.
- Uniswap prize: `FEEDBACK.md` in the repo; Uniswap Developer Feedback Form submitted with a link
  to it; README points to the exact contracts and lines.
- Partner prizes: the builder selected one, the Uniswap Foundation, on 6 December; ENS is cut and
  not entered (`docs/decisions.md`). Every required file and form for the selected prize complete,
  with a clear explanation of the integration.
- Video: 2 to 4 minutes, own voice, at least 720p, no AI voiceover.

## Secrets and keys

- Read secrets only from environment variables (see `.env.example`). Never print, log or commit them.
- `.env` is git-ignored. Use throwaway keys funded only with demo amounts; never a personal wallet.
- Anything prefixed `VITE_` (the app uses `VITE_BURSAR_RPC_PRIMARY` and
  `VITE_BURSAR_RPC_SECONDARY`) is bundled into browser JavaScript and is public; the same holds for
  any other browser-bundled prefix. Never put a private key or an unrestricted RPC credential there:
  use a public endpoint or a browser-restricted key (domain allowlist, rate limit), and keep
  privileged RPC URLs server-side.
- Never broadcast a mainnet transaction without the builder's explicit go-ahead in the session.
