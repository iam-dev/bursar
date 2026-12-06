# Bursar — ETHGlobal Agentic Markets 2026: submission text

Version: 0.6 — v0.5 with the independent review amendments of 6 December 2026 (#16.7.8)

Evidence baseline: Claude Code re-review of main at 2db429f, 5 December 2026; check of v0.3 against
`main` at `be61d1e`, 6 December 2026. Claude Code reran the README quickstart from a clean clone
for #16.7 ([`docs/spikes/16-docs-audit-checks.txt`](../spikes/16-docs-audit-checks.txt)); that is
the implementation side's rerun. The independent review of 6 December (ChatGPT, relayed by the
builder) inspected the documents, CI and records but did not rerun tests. **Current status
(6 December, about 12:25):** submitted; the demo Safe is deployed on Base mainnet (#9); the hosted
URL https://bursarprotocol.xyz is live (#66, Netlify; status line of 6 December, afternoon, in section 8). See the status lines in section 8.

Changes from v0.3 (6 December):

- Uniswap implementation link re-pinned to `2db429f`, lines 99–117, to match the README and
  [`uniswap-prize.md`](uniswap-prize.md). **Correction (v0.5):** v0.4 gave the reason as "at
  `7d5cf24`, line 99 is a blank closing brace". That was wrong: the original v0.3 link was valid
  (`conditions()` is at line 99 at `7d5cf24`; the file is unchanged between the two commits). The
  re-pin changes nothing but the commit in the URL.
- Demonstration URL: domain `bursarprotocol.xyz` named; hosting is pending (Notion task "Host the
  frontend on the VPS at bursarprotocol.xyz").
- Checklist and pre-submission notes updated for work merged since v0.3: README (#17 closed),
  `FEEDBACK.md` finalised (PR #61).
- Section 4: the approved form selections (Building from Scratch; Top 10 Finalist & Partner
  Prizes) listed explicitly (review of PR #65, F2).
- Section 8: Classic track eligibility confirmed by the builder; `AI-USE.md` and
  `docs/decisions.md` brought in line with `docs/kickoff-gate.md`.

Changes in v0.5 (documentation audit, #16.7): the corrected re-pin reason above; the video
timeline replaced by the rendered script's; the obsolete v0.3 review notes removed from section 8;
evidence kinds told apart (section 8); the unsourced "live judging" line removed.

Everything else is the builder's v0.3 text, unchanged.

## 1. Project details

- Project name: Bursar
- Category: Security
- Emoji: 🔍
- Demonstration URL: https://bursarprotocol.xyz — live (Netlify behind Cloudflare, not the VPS);
  live read checked on 6 December (section 8)
- Repository: https://github.com/iam-dev/bursar/

### Short description (100 characters maximum)

Inspect, test and verify financial permissions for autonomous agents before delegating authority.

### Description

Know what your agent can do with your treasury.

As autonomous agents gain authority over onchain funds, treasury operators need to understand what they are actually authorizing.

Bursar is a financial permission verification tool for autonomous agents. Permission systems define what an agent should be allowed to do. Bursar examines what those permissions actually authorize.

- Inspect: Examine a registered demonstration Safe’s Zodiac Roles configuration, including authorized contracts, functions, token pairs, recipients and input allowances. Identify whether the role matches the supported preset, differs from it or remains unknown.
- Test: Examine six execution controls: one authorized swap and five prohibited actions — token transfer, changed recipient, over-allowance, token approval and unapproved token. Distinguish expected restriction rejections, unexpected outcomes and inconclusive evidence.
- Understand: Review configuration matching, execution-test evidence and overall role verification as separate findings.

Safe holds the funds, Zodiac Roles enforces permissions and Uniswap provides the financial action. Bursar builds on this infrastructure with a focused workflow combining exact preset matching at a stated block, reproducible execution tests, decoded restriction reasons and explicit verification criteria.

Permission drift and revocation are demonstrated through recorded fork evidence. A Model Context Protocol (MCP) server exposes verification evidence to agents through two read-only tools. A deterministic goal-driven agent demonstrates how that evidence can inform a revised plan, a permitted swap and a decision not to trade.

Verification is limited to the inspected role, supported restrictions and observed evidence at the stated block. Unsupported configurations, mismatches and missing or inconclusive evidence cannot produce a verified result. Authorized input is not a maximum-loss estimate. Bursar does not certify wallet security or protect against trading losses.

Before kickoff, AI tools assisted with research, planning and branding. Implementation began after kickoff. The pre-kickoff work was disclosed to ETHGlobal, and the full record is in AI-USE.md.

Verify before you delegate.

### How it’s made

Bursar combines Safe, Zodiac Roles v2.1.1, Uniswap Universal Router 2.1.2, Permit2, Foundry, Base and a React frontend.

The supported permission preset restricts a role to a single V3 exact-input swap from WETH to USDC in the 0.05% pool. It binds the target, function, operation type, recipient (the Safe), per-hop price floor and input allowance. Token approvals remain owner-held.

A TypeScript inspector compares role configurations against the supported preset. Foundry tests on a pinned Base fork exercise authorized and prohibited actions, cumulative allowance sequences, revocation and permission drift. Decoded Roles errors establish whether negative controls were rejected for the intended restriction. Unrelated or unexplained failures are inconclusive; unexpected successful prohibited actions are verification failures. The interface states that each control was simulated from the agent’s address and was not signed by the agent’s key.

The React 19 and Vite frontend uses viem. It can read a registered Safe’s configuration live from public Base RPC endpoints, but no public demonstration Safe is registered yet, so the demonstration uses recorded local-fork evidence. Recorded execution evidence and live reads are distinct. An MCP server exposes read-only evidence to a deterministic agent; the demo does not use an LLM.

Overall role verification requires an exact configuration match, all required execution outcomes with established reasons, and completed scope checks. A configuration match alone or passing execution tests alone is insufficient.

### Deployment wording — choose exactly one and append to the public description and technical explanation as appropriate

**Level C — current evidence baseline:**

The demonstration presents recorded Foundry tests and inspector evidence from a local Base fork pinned at block 65,890,000. The demo Safe has not been deployed to public Base. The application labels recorded evidence explicitly.

*Conditional sentence — append only after confirming the hosted build supports public Base reads:*
The hosted build can read a Safe’s configuration on Base live, but execution evidence shown is recorded, not live.

**Level B — only after public deployment and successful live-read verification:**

The demo Safe and Zodiac Roles are deployed on Base at [confirmed addresses]. The application reads the deployed configuration at block [confirmed block]. Execution evidence is separately labeled as recorded fork evidence unless live execution testing has actually been implemented and verified.

*Confirmed values for the placeholders (6 December, #9):* Safe `0xB6591f7bE87E41336793377d466f93D58f118db6`, Roles `0x13068210Fd608720C0134B4Ff25880Ed75456343`; deployment read back at block 66,822,252 and verified again from a separate session; inspector "matches preset" at block 66,825,720 from public endpoints ([`docs/deployments/base-mainnet.md`](../deployments/base-mainnet.md)). In the public text, name the block the hosted application shows, not these. **Still unconfirmed:** the live read from the hosted build's own origin (#11: CSP and rebuild on the VPS). Use Level B only once that read works.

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

Maximum 4:00; own voice, at least 720p per project plan. Do not speed up footage.

The rendered video follows [`video/src/script/segments.ts`](../../video/src/script/segments.ts)
(planned times from [`video/SPEAKER-SCRIPT.md`](../../video/SPEAKER-SCRIPT.md), 522 words). With
placeholder timing the render is 3:49 (3:45 of narration plus a 4 second tagline hold); after the
voice-over is synced the length follows the recording. Check the final export is 1080p and under
four minutes.

| Planned time | Content |
| --- | --- |
| 0:00–0:25 | Problem: delegated authority needs evidence |
| 0:25–1:07 | Inspect: the role, its permitted actions and the authorized input |
| 1:07–2:13 | Test: authorized and prohibited controls, and the agent |
| 2:13–2:48 | Understand: three separate findings and the evidence boundaries |
| 2:48–3:13 | Revocation and drift (recorded evidence) |
| 3:13–3:45 | Architecture, limits and closing |

Closing: Bursar. Verify before you delegate.

**Proposed pre-kickoff disclosure for the video (awaiting builder approval; the approved script is
not changed).** ETHGlobal's rules, as reported by the builder's independent review of 6 December,
ask for pre-existing work to be disclosed in the repository history, the video and the description.
Proposed line, spoken over the closing architecture beat (about 6 seconds):

> "Before kickoff, I used AI tools for research, planning and branding. All code was written after
> kickoff, and the full record is in AI-USE.md."

If approved, add it to `video/src/script/segments.ts`, regenerate `SPEAKER-SCRIPT.md`, check the
subtitles and timing, and confirm the length stays between 2 and 4 minutes. Check the wording and
any artwork permission against the organizer correspondence first.

## 6. Future opportunities

Suggested selections, subject to builder’s actual intentions and available options: continuing development, grants, ecosystem introductions, accelerators.

## 7. Final submission checklist

- [x] Land README update (#17): actual implementation status, real screenshot, quickstart, reproducible commands, exact implementation links and limitations. (#17 closed)
- [x] Refresh `FEEDBACK.md` (#18.5, PR #61).
- [ ] Submit the Uniswap feedback form (#18.6); record evidence on #18.
- [ ] Decide Level B vs Level C; complete #9 only with builder-authorized broadcast.
- [x] Host frontend at https://bursarprotocol.xyz and verify the public demo URL (#66; live read 3 of 3; the builder's incognito check still open).
- [ ] Choose accurate deployment wording and remove all placeholders.
- [ ] Confirm branding permissions and upload logo, cover and at least three genuine screenshots.
- [ ] Confirm tech stack and AI-use log.
- [ ] Select Classic and qualifying Uniswap prize; leave ENS unselected.
- [ ] Decide on the proposed video disclosure line (section 5); then record and upload the demo video.
- [ ] Verify public repository, commit history, final claims and evidence links.
- [ ] Submit project.

Internal target: Sunday 6 December 2026, 16:00 Amsterdam time. Official deadline per project plan: 18:00.

## 8. Notes for the builder (not public submission copy)

Do not paste internal notes, conditional headings or this section into ETHGlobal. Select Base only
in the network field.

- **Eligibility:** Classic track eligibility was recorded as confirmed on 4 December in
  `docs/kickoff-gate.md` and confirmed again by the builder on 6 December; `AI-USE.md` and
  `docs/decisions.md` agree. No eligibility explanation is needed in the form. Eligibility is not
  approval of any specific pre-kickoff artwork (section 2).
- **Kinds of evidence, kept apart in every claim:**
  - *Unsigned simulations:* the interface's six controls are read-only `eth_call`s from the agent
    address on a local Base fork, "not signed by the agent's key" (recorded in
    `app/src/recorded/*.json`).
  - *Foundry fork tests:* calls as the agent address with `vm.prank`; not signed.
  - *Signed local-fork controls:* `script/signed-controls.sh` sends eight controls as transactions
    signed with anvil's public development key on a loopback fork (chain ID 31337), recorded in
    `docs/spikes/06-signed-records.json`.
  - *MCP agent execution:* the agent's one swap was mined on a local fork from the agent address
    through Anvil account impersonation (`anvil_impersonateAccount`, then `eth_sendTransaction`;
    `mcp/src/agent/chain.ts`), not signed with a key
    (`mcp/evidence/agent-transcript-d65a7e4.json`).
  - *Public-chain execution:* none. Level B wording covers public configuration reads only;
    execution evidence stays recorded fork evidence.
- **Uniswap permalink:** valid; re-pin only if the preset changes.
- **Status (6 December, afternoon): hosted build live.** https://bursarprotocol.xyz, `www` and
  `bursar-frontend.netlify.app` serve `assets/index-DW75Vjc6.js`, the same file a build of `main`
  at `2a9c957` produces (PR #74, the live-read retry). Three headless live reads by Claude Code from
  that origin returned "matches preset" at blocks 66,848,500, 66,848,600 and 66,848,713, with every
  RPC answer 200. That is configuration evidence (result 1) only. Not checked: the wrong-network
  state, and the builder's incognito check. No CSP header is served.
- **Status (6 December, about 12:25, superseded): submitted.** The builder submitted the project to ETHGlobal;
  showcase https://ethglobal.com/showcase/bursar-cidd4 (reported by the builder; the page is behind
  a Cloudflare challenge and was not fetched from the session). The video is uploaded (builder). The
  submitted form's field values are as the builder entered them; this draft is not a copy of it.
  Still open after submission: hosted build at bursarprotocol.xyz with its live read (#11, #66),
  the Uniswap developer feedback form (#18.6).
- **Status (6 December, about 12:20, superseded):** #9 deployed on Base mainnet (eleven transactions, read back
  at block 66,822,252, `--verify` repeated from a separate session; inspector "matches preset" at
  block 66,825,720; no swap on mainnet). Open: hosted build's live read (#11), video (#21), feedback
  form (#18.6), PR #71 to merge.
- **Status (6 December, about 07:00, superseded):** README done (#17 closed); `FEEDBACK.md` done, feedback form
  open (#18.6); public deployment not done (#9; the builder plans it for 09:00); hosting at
  bursarprotocol.xyz not done; video rendered with placeholder timing, voice-over open (#21).
  Builder inputs still open: design tools (section 3) and the feedback rating (section 4).

Sources: the builder's v0.3 (written from three independent reviews that are not in this
repository), the repository README, `CLAUDE.md`, `AI-USE.md` and the documentation audit (#16.7).
