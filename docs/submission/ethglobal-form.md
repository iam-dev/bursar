# Bursar — ETHGlobal Agentic Markets 2026: submission text

Version: 0.4 — v0.3 (revised after the second independent review) with the corrections from the
Claude Code check of 6 December 2026, about 06:15, against `main` at `be61d1e`

Evidence baseline: Claude Code re-review of main at 2db429f, 5 December 2026; check of v0.3 against
`main` at `be61d1e`, 6 December 2026. No independent test rerun in this revision. Public deployment
and hosted URL remain unconfirmed. Select the applicable deployment wording before submission.

Changes from v0.3 (6 December):

- Uniswap implementation link re-pinned to `2db429f`, lines 99–117 (at `7d5cf24`, line 99 is a
  blank closing brace; `conditions()` starts at line 101). Same link as
  [`uniswap-prize.md`](uniswap-prize.md).
- Demonstration URL: domain `bursarprotocol.xyz` named; hosting is pending (Notion task "Host the
  frontend on the VPS at bursarprotocol.xyz").
- Checklist and pre-submission notes updated for work merged since v0.3: README (#17 closed),
  `FEEDBACK.md` finalised (PR #61).
- Section 4: the approved form selections (Building from Scratch; Top 10 Finalist & Partner
  Prizes) listed explicitly (review of PR #65, F2).
- Section 8: Classic track eligibility confirmed by the builder; `AI-USE.md` and
  `docs/decisions.md` brought in line with `docs/kickoff-gate.md`.

Everything else is the builder's v0.3 text, unchanged.

## 1. Project details

- Project name: Bursar
- Category: Security
- Emoji: 🔍
- Demonstration URL: https://bursarprotocol.xyz — **pending**: enter only after the hosted build is
  verified (VPS and Cloudflare DNS; the nameservers already point to Cloudflare)
- Repository: https://github.com/iam-dev/bursar/

### Short description (100 characters maximum)

Inspect, test and verify financial permissions for autonomous agents before delegating authority.

### Description

Know what your agent can do with your treasury.

As autonomous agents gain authority over onchain funds, treasury operators need to understand what they are actually authorizing.

Bursar is a financial permission verification tool for autonomous agents. Permission systems define what an agent should be allowed to do. Bursar examines what those permissions actually authorize.

- Inspect: Examine a Safe’s Zodiac Roles configuration, including authorized contracts, functions, token pairs, recipients and input allowances. Identify whether the role matches the supported preset, differs from it or remains unknown.
- Test: Examine six execution controls: one authorized swap and five prohibited actions — token transfer, changed recipient, over-allowance, token approval and unapproved token. Distinguish expected restriction rejections, unexpected outcomes and inconclusive evidence.
- Understand: Review configuration matching, execution-test evidence and overall role verification as separate findings.

Safe holds the funds, Zodiac Roles enforces permissions and Uniswap provides the financial action. Bursar builds on this infrastructure with a focused workflow combining exact preset matching at a stated block, reproducible execution tests, decoded restriction reasons and explicit verification criteria.

Permission drift and revocation are demonstrated through recorded fork evidence. A Model Context Protocol (MCP) server exposes verification evidence to agents through two read-only tools. A deterministic goal-driven agent demonstrates how that evidence can inform a revised plan, a permitted swap and a decision not to trade.

Verification is limited to the inspected role, supported restrictions and observed evidence at the stated block. Unsupported configurations, mismatches and missing or inconclusive evidence cannot produce a verified result. Authorized input is not a maximum-loss estimate. Bursar does not certify wallet security or protect against trading losses.

Verify before you delegate.

### How it’s made

Bursar combines Safe, Zodiac Roles v2.1.1, Uniswap Universal Router 2.1.2, Permit2, Foundry, Base and a React frontend.

The supported permission preset restricts a role to a single V3 exact-input swap from WETH to USDC in the 0.05% pool. It binds the target, function, operation type, recipient (the Safe), per-hop price floor and input allowance. Token approvals remain owner-held.

A TypeScript inspector compares role configurations against the supported preset. Foundry tests on a pinned Base fork exercise authorized and prohibited actions, cumulative allowance sequences, revocation and permission drift. Decoded Roles errors establish whether negative controls were rejected for the intended restriction. Unrelated or unexplained failures are inconclusive; unexpected successful prohibited actions are verification failures. The interface states that each control was simulated from the agent’s address and was not signed by the agent’s key.

The React 19 and Vite frontend uses viem and supports live configuration reads. The recorded execution evidence and live reads are distinct. An MCP server exposes read-only evidence to a deterministic agent; the demo does not use an LLM.

Overall role verification requires an exact configuration match, all required execution outcomes with established reasons, and completed scope checks. A configuration match alone or passing execution tests alone is insufficient.

### Deployment wording — choose exactly one and append to the public description and technical explanation as appropriate

**Level C — current evidence baseline:**

The demonstration presents recorded Foundry tests and inspector evidence from a local Base fork pinned at block 65,890,000. The demo Safe has not been deployed to public Base. The application labels recorded evidence explicitly.

*Conditional sentence — append only after confirming the hosted build supports public Base reads:*
The hosted build can read a Safe’s configuration on Base live, but execution evidence shown is recorded, not live.

**Level B — only after public deployment and successful live-read verification:**

The demo Safe and Zodiac Roles are deployed on Base at [confirmed addresses]. The application reads the deployed configuration at block [confirmed block]. Execution evidence is separately labeled as recorded fork evidence unless live execution testing has actually been implemented and verified.

Do not publish placeholders or Level B wording before confirming deployment and evidence. A hosted frontend is required in either case. Copy only the applicable public paragraph (and the conditional sentence only if confirmed), not the headings or internal instructions.

## 2. Images

- Logo: 512 × 512 px, approved wordmark-first identity.
- Cover: 16:9, suggested 1280 × 720 px. Bursar / Verify before you delegate / Financial permission verification for autonomous agents / Inspect · Test · Understand.
- Confirm organizer approval covers any pre-kickoff artwork before use.

### Screenshots

Use actual application screenshots from `app/e2e/screenshots/`:

| File | Purpose |
| --- | --- |
| `recorded-demo.png` | Main screen, inspection and three separate findings |
| `recorded-control-expanded.png` | Decoded execution evidence |
| `live-mismatch.png` | Permission mismatch: live read of a modified role on a local Base fork |
| `live-unknown.png` | Unknown: live read of an unsupported configuration (periodic refill) on a local Base fork |
| `recorded-revocation.png` | Revocation evidence |
| `recorded-drift.png` | Permission drift evidence |

Minimum three. Confirm each screenshot accurately labels its evidence mode; do not relabel live configuration reads as recorded execution results. Do not use the fictional prototype as implementation evidence.

## 3. Tech stack

| ETHGlobal field | Selection |
| --- | --- |
| Ethereum developer tools | Foundry (Forge, Anvil), viem |
| Networks | Base |
| Languages | Solidity, TypeScript |
| Web frameworks | React, Vite |
| Databases | None |
| Design tools | TODO — builder to confirm actual tools |
| Other technologies | Safe, Zodiac Roles v2.1.1, Uniswap Universal Router 2.1.2, Permit2, MCP SDK, Vitest, Playwright |

### AI-use disclosure

Claude Code (Anthropic) wrote most of the code, tests, specifications and documentation in this repository, working task by task from builder-approved specifications. The builder reviewed and approved pull requests and made the project decisions. ChatGPT (OpenAI) was used for independent reviews of specifications, code and wording, and drafted the original README and product rationale.

Before kickoff, ChatGPT and Claude were used for idea validation, research, planning and branding; no project code was written before kickoff. AI assistance is documented in AI-USE.md, including session times and affected files.

https://github.com/iam-dev/bursar/blob/main/AI-USE.md

Builder must confirm accuracy and update the log through final submission.

## 4. Track & prizes

- Classic track
- Form selections (builder, 6 December, `docs/decisions.md`): **Building from Scratch** and
  **Top 10 Finalist & Partner Prizes**.
- Build with Uniswap (Classic track) — select once requirements are satisfied.
- ENS — do not select; not implemented.
- No additional prizes without verified qualifying integrations.

### Uniswap: why applicable

Bursar verifies an autonomous agent’s permission to swap on Uniswap. A Zodiac Roles preset restricts the agent to Universal Router 2.1.2 execute with a single V3 exact-input swap (WETH to USDC, 0.05% pool), recipient pinned to the Safe, a per-hop price floor and capped input allowance. Recorded Base fork tests demonstrate an authorized swap and negative controls with decoded restriction reasons.

### Implementation link

https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/UniswapV3SingleHopPreset.sol#L99-L117

Re-pin to final submitted commit if changed; add exact links to related tests and integration code in README. (`conditions()` is still at lines 99–117 on `main` at `be61d1e`.)

### Developer feedback

The per-hop price floor (minHopPriceX36) and the V3TooLittleReceivedPerHop error helped bound swaps and attribute failures. During integration work, we did not find documentation explaining when errors are wrapped in ExecutionFailed. Other challenges for permission systems included the allow-revert flag in the command byte, multiple entry points and the packed path encoding without separate structured pair and fee fields. Details are recorded in FEEDBACK.md.

https://github.com/iam-dev/bursar/blob/main/FEEDBACK.md

Rating: TODO — builder’s own assessment, not an AI-generated rating.

Before submission: `FEEDBACK.md` is finalised and the draft status removed (#18.5, PR #61). Still to do: submit the developer feedback form (#18.6); record the confirmation, URL and the commit SHA of `FEEDBACK.md` on issue #18 and the corresponding Notion task.

## 5. Video

Target 3:30; maximum 4:00; own voice, at least 720p per project plan. Do not speed up footage.

| Time | Content |
| --- | --- |
| 0:00–0:25 | Problem: delegated authority needs understandable evidence |
| 0:25–1:05 | Inspect role, permitted actions and authorized input |
| 1:05–2:10 | Show authorized and prohibited controls; include 15 seconds of deterministic MCP agent demonstration |
| 2:10–2:45 | Explain the three findings and evidence boundaries |
| 2:45–3:10 | Show revocation or drift; identify recorded evidence |
| 3:10–3:30 | Architecture, limitations and closing tagline |

Closing: Bursar. Verify before you delegate.

(Internal note: the built video follows its own script, `video/src/segments.ts`, at 3:49 with
placeholder timing; check the final export is 1080p and under four minutes.)

## 6. Future opportunities

Suggested selections, subject to builder’s actual intentions and available options: continuing development, grants, ecosystem introductions, accelerators.

## 7. Final submission checklist

- [x] Land README update (#17): actual implementation status, real screenshot, quickstart, reproducible commands, exact implementation links and limitations. (#17 closed)
- [x] Refresh `FEEDBACK.md` (#18.5, PR #61).
- [ ] Submit the Uniswap feedback form (#18.6); record evidence on #18.
- [ ] Decide Level B vs Level C; complete #9 only with builder-authorized broadcast.
- [ ] Host frontend at https://bursarprotocol.xyz and verify the public demo URL.
- [ ] Choose accurate deployment wording and remove all placeholders.
- [ ] Confirm branding permissions and upload logo, cover and at least three genuine screenshots.
- [ ] Confirm tech stack and AI-use log.
- [ ] Select Classic and qualifying Uniswap prize; leave ENS unselected.
- [ ] Record and upload demo video.
- [ ] Verify public repository, commit history, final claims and evidence links.
- [ ] Submit project.

Internal target: Sunday 6 December 2026, 16:00 Amsterdam time. Official deadline per project plan: 18:00. Live judging round 2 per review: Monday 7 December, 18:00 Amsterdam time.

## 8. Independent review notes (not public submission copy)

This revision retains the accepted v0.2 changes and incorporates F1–F4 and the minor findings from submission-v0.2-review.md. Screenshot live reads are local-fork development evidence; controls are simulated and unsigned; the hosted live-read claim is conditional on confirming the actual public build; the pre-kickoff disclosure is stated directly for builder confirmation. Select Base only in the network field. Classic eligibility was confirmed on 4 December per the review of docs/kickoff-gate.md; no eligibility explanation is needed in the form. Do not paste internal notes, conditional headings or this section into ETHGlobal. The Uniswap permalink remains valid per the re-review; re-pin if the preset changes.

**Eligibility (v0.4):** confirmed by the builder on 6 December; `AI-USE.md` and `docs/decisions.md`
now agree with `docs/kickoff-gate.md`.

The second review still identifies five open P0s: README (#17), FEEDBACK.md and feedback form (#18), deployment decision (#9; no broadcast), hosted demo URL, and video. Level C remains the default until public deployment is confirmed. This draft does not claim those blockers have been resolved. No test counts are invented. The reviewer should check the final commit, screenshots, organizer approvals, technical claims and submission fields. No GitHub, Notion or ETHGlobal changes were made by preparing this document.

(v0.4 status of those five: README done (#17 closed); `FEEDBACK.md` done, form open; deployment
planned for 6 December 09:00 by the builder; hosting at bursarprotocol.xyz in progress; video built,
voice recording open.)

Sources: original bursar-submission-review.md, independent submission-draft-review.md, second independent submission-v0.2-review.md, repository README, CLAUDE.md and AI-USE.md, and supplied ETHGlobal form screenshots.
