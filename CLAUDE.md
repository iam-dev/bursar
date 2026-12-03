# Bursar: context for Claude Code

Bursar is a solo entry for **ETHGlobal Agentic Markets** (3 to 6 December 2026). It is a verifier
for autonomous agents' financial permissions: given a Safe on Base with a Zodiac Roles
configuration, it **inspects** what the agent's role authorizes, **tests** whether the restrictions
hold, and shows what is **verified, inconclusive or unsupported**.

Stack: **Safe** (treasury/smart account) + **Zodiac Roles** (permission config and enforcement) +
**Bursar** (inspection and live testing of one supported deployed role). Swap integration:
**Uniswap**. Network: **Base**. Bursar complements Zodiac; it does not replace it.

Source of truth for scope and tasks: the Notion workspace "Bursar" (Execution plan, Task List).
Scope is frozen. Do not add features that are not on the task list.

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

## Build phases and gates

Do not start a phase until the previous gate passes.

| Phase | Hours | Work | Gate |
| --- | --- | --- | --- |
| 1. Prove it | 0 to 7 | Uniswap router vs Roles conditions spike; read-only simulation spike; revert-reason decoding; fork tests for positive and negative controls | A valid swap succeeds and the attacks revert for the right reasons |
| 2. Core | 7 to 16 | Uniswap preset with owner-held approvals; fuzz test on cumulative allowance; deploy the demo Safe + Roles; inspector logic | Inspector returns "matches preset" on the demo Safe and "unknown" on a modified one |
| 3. Product | 16 to 24 | Single screen; live simulation results; revocation flow; minimal agent loop; before-and-after replay; permission drift | End-to-end demo runs twice without manual fixes |
| 4. Submit | 24 to 30 | Feature freeze; README; partner requirements; video; submission | Submitted by 16:00 Sunday |

Router fallback: if the Uniswap API route fails by hour 4, switch to the single-swap router
(any part of the Uniswap stack, v2/v3/v4, qualifies for the prize; the API is not required).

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

## Preset requirements (Uniswap)

The preset restricts target, function, operation type (no delegatecall), token pair, recipient
(must be the Safe) and input allowance. No overlapping unrestricted grant may exist for the same
function. Document the preset so it can be reused and compared byte-for-byte by the inspector.

## Engineering conventions

- **Contracts and tests: Foundry.** Fork tests run against Base (`forge test --fork-url $BASE_RPC_URL`).
  Pin a fork block in tests so results are reproducible.
- Simulations for the positive control and all attacks read **the same block**; always show that block number.
- Tell permission reverts apart from unrelated failures (decode Roles errors; anything else is inconclusive).
- Front end: one screen answering "what can my agent do, how much, and what was verified". Plain
  words first, evidence behind an expand. Needs an example-address button and clear states for
  loading, wrong network, bad address, slow RPC timeout and inconclusive results.
  (Framework is not chosen on the board; *guess*: Next.js/Vite + viem. Confirm before scaffolding.)
- Minimal agent loop: the agent decides whether to trade and makes one legitimate swap inside its
  role. Budget about three hours. (*Guess*: an LLM call drives the decision; confirm which model/provider.)
- README must link to the exact lines that implement each claim and each partner integration.

## Wording rules (UI, README, video)

- Use: "authorized input", "verified bounded role", "matches preset", "unknown", "inconclusive".
- Never use: "safe" (as a claim), "secure", "guaranteed", "maximum loss".
- Bursar does not certify wallet security or protect against trading losses. Unsupported
  configurations remain unverified. Say so plainly.

## Cut order when time runs short (cut from the top)

1. ENS, result export, multiple roles (optional P2)
2. Live simulation, one level at a time: A) live on a pasted Safe, B) live on the demo Safe only,
   C) recorded fork-test results. Always label which level is shown.
3. Elaborate before-and-after presentation (keep a plain version)
4. Permission drift in the live demo (show it through fork tests instead)
5. Minimal agent loop, last resort only

**Never cut:** positive and negative controls, exact-match verification, unknown handling, a
working deployment, the video.

## Submission requirements

- Public repository with steady commit history and planning notes.
- README: what it does, limits, quickstart, reproducible test commands, AI-use disclosure, line links per partner.
- Uniswap prize: `FEEDBACK.md` in the repo; Uniswap Developer Feedback Form submitted with a link
  to it; README points to the exact contracts and lines.
- ENS (only if kept): names resolve on Sepolia or Mainnet; live demo link.
- Video: 2 to 4 minutes, own voice, at least 720p, no AI voiceover.

## Secrets and keys

- Read secrets only from environment variables (see `.env.example`). Never print, log or commit them.
- `.env` is git-ignored. Use throwaway keys funded only with demo amounts; never a personal wallet.
- Never broadcast a mainnet transaction without the builder's explicit go-ahead in the session.
