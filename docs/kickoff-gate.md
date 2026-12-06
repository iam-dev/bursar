# Kickoff gate: first-hour compliance check

Tracks [issue #20](https://github.com/iam-dev/bursar/issues/20) and the Notion task
[Kickoff gate: first-hour compliance check](https://app.notion.com/p/4231bb1b70ea81df8a29d912b3f3a7ac)
(Task List execution order 7). Phase 1 feature work starts only after the builder has confirmed
every item below. Notion is the source of truth; this file collects the evidence in one place.

Compiled Friday 4 December 2026, 07:50 Netherlands time, by Claude Code from the Notion
records and the repository. Claude Code ticks nothing on the builder's behalf.

## Status per item

> **Current status (reconciled 6 Dec, #16.7.5):** all eight items are done and ticked in all three
> records (see "Record mismatch" below, updated 4 Dec about 09:00). The "Ticked in" and "Still
> needed" columns of this table show the first write-up on 4 Dec, before the builder's later ticks,
> and are kept as that record.

"Ticked in" lists the three records that carry the checklist: the Notion gate task (**T**), the
Execution plan section 4 (**P**) and GitHub issue #20 (**G**). They disagree; see "Record
mismatch" below.

| # | Item | Ticked in | Evidence | Still needed |
| --- | --- | --- | --- | --- |
| 1 | Classic track eligibility confirmed by ETHGlobal | T, P, G | Builder asked ETHGlobal and confirmed eligible, recorded 4 Dec ([gate task](https://app.notion.com/p/4231bb1b70ea81df8a29d912b3f3a7ac); [disclosure task](https://app.notion.com/p/4231bb1b70ea816eb1d3d67c12e10502), Done) | Nothing |
| 2 | Official deadline confirmed, working window calculated | P | [Kickoff-time task](https://app.notion.com/p/4231bb1b70ea81c3a00fc17744268090), Done: hacking began Thu 3 Dec 18:00, submissions due Sun 6 Dec 18:00 (Europe/Amsterdam), from the ETHGlobal schedule checked 2 Dec. Re-confirmed 4 Dec from the event prizes page (pasted by the builder): submission deadline 2026-12-06 17:00 UTC, which is 18:00 Amsterdam. Window below | Builder tick in T and G |
| 3 | Solo participation confirmed | T, P | [Apply task](https://app.notion.com/p/4231bb1b70ea8192a442ebe50368968c), Done: "Application accepted and solo participation confirmed". The task title still carries "Todo: Staking ETH". The builder's ETHGlobal hacker record (prizes page, 4 Dec) shows the application confirmed, Classic track, solo, and the ETH stake confirmed | Builder tick in G; the "Todo: Staking ETH" in the Notion title can be cleared |
| 4 | Uniswap track requirements read: API, router version, files and forms | none | [Partner-track task](https://app.notion.com/p/4231bb1b70ea81a09b80e8e28d95d4af), Done, prize text read 2 Dec: any part of the Uniswap stack qualifies (API, v2/v3/v4 AMM, v4 hooks, other protocols); API not required; public repo, `FEEDBACK.md`, [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) with the `FEEDBACK.md` link; README links to exact lines; submissions audited. Router decided on the [Answers page](https://app.notion.com/p/42b1bb1b70ea8144a083d28dcd0ca759) (revised 4 Dec): Universal Router 2.1.2 on Base (`0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40`), single-hop exact-in, command `0x00` only; fallback SwapRouter02 `exactInputSingle`; Roles v2.1.1 mastercopy `0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5`. Builder confirmed read, 4 Dec. Re-read 4 Dec on the [prizes page](https://ethglobal.com/events/agenticmarkets/prizes/uniswap-foundation) (pasted by the builder): "Build with Uniswap", $3,000 (1st $1,500, 2nd $1,000, 3rd $500), Classic track; "Build on or integrate any part of the Uniswap stack, including the Uniswap API, the Uniswap AMM (v2, v3, or v4), CCA, or any other Uniswap protocol"; same files and forms as above. **No network restriction is stated.** The separate $2,000 Uniswap prize is for the Continuity track only | Nothing |
| 5 | Accepted deployment networks checked | none | Uniswap prize: no network restriction in the prize text (4 Dec), so Base qualifies as far as that text goes. General judging: the prizes page states no chain rule; Base appears only in the event's technology tag list, which is not an acceptance rule. No other record found. **Builder decided 4 Dec: keep Base**, accepting the residual risk; see [decisions.md](decisions.md) | Nothing |
| 6 | Repository created at kickoff; history starts here | T | `git log`: `30ea629` Initial commit, 3 Dec 18:37:09 +01:00, 37 minutes after hacking began. All commits since are documentation | Builder tick in P and G |
| 7 | AI-use log started (`AI-USE.md`) | T, P | `AI-USE.md` added in `e54a2f0`, 3 Dec 19:23 +01:00; Build log in use | Builder tick in G |
| 8 | Video and judging requirements re-read | none | Recorded in CLAUDE.md and Execution plan section 8: 2 to 4 minutes, own voice, at least 720p, no AI voiceover. Judging criteria in Execution plan section 1: Technicality, Practicality, Usability, WOW factor, Originality. Neither is dated or sourced to an official page. The event schedule (prizes page, 4 Dec) adds: Feedback Session Fri 4 Dec 19:00 (120 min); **Judging round 1 (async) Sun 6 Dec 21:00; Judging round 2 (live) Mon 7 Dec 18:00**; closing Thu 10 Dec 18:00 (all Amsterdam time) | Builder: re-read the info/details page (judging criteria, video rules) and confirm; plan to be available Mon 7 Dec 18:00 |

## Working window

Measured at Friday 4 December, 07:47 Netherlands time.

| Measure | Value |
| --- | --- |
| Total elapsed window (kickoff to official deadline) | 72 h (70 h to the internal target) |
| Elapsed since kickoff | about 13 h 45 min |
| Remaining elapsed time to the internal target (Sun 16:00) | about 56 h |
| Remaining elapsed time to the official deadline (Sun 18:00) | about 58 h |
| Working-hour budget for the whole build (Execution plan section 5) | about 30 h, spread across those 56 h with sleep |
| Working hours used so far | not recorded; only documentation commits exist since kickoff |
| Next fixed point | Project Feedback Session, Fri 4 Dec 19:00 to 21:00, about 11 h away; the aim was phase 1 working by then |

## Record mismatch

Updated 4 Dec, about 09:00. The builder has since ticked items 2, 3, 6, 7 and 8 in T and/or G;
Claude Code mirrored the builder's item 8 tick from G into T. The builder confirmed item 4 in the
session on 4 Dec; Claude Code ticked it in T, P and G and mirrored the builder's ticks for items 6 and 8 into P.

The three checklists:

| Item | Notion gate task (T) | Execution plan section 4 (P) | Issue #20 (G) |
| --- | --- | --- | --- |
| 1 Eligibility | ✓ | ✓ | ✓ |
| 2 Deadline | ✓ | ✓ | ✓ |
| 3 Solo | ✓ | ✓ | ✓ |
| 4 Uniswap requirements | ✓ | ✓ | ✓ |
| 5 Networks | ✓ | ✓ | ✓ |
| 6 Repository | ✓ | ✓ | ✓ |
| 7 AI-use log | ✓ | ✓ | ✓ |
| 8 Video and judging | ✓ | ✓ | ✓ |

At the first write-up, every item ticked in either Notion record (1, 2, 3, 6, 7) was supported by
the evidence above.
Claude Code changed ticks only to record the builder's confirmations. All eight items are ticked in all
three records; the builder confirmed item 5 (keep Base) on 4 Dec.

## Not verified from source

Claude Code tried to read the official ETHGlobal pages on 4 December (event, prizes, info and
rules). The cloud session's network blocked `ethglobal.com` at first. After the builder's environment
was changed to allow it, the site returned a Cloudflare bot check ("Just a moment...") to
automated requests. Claude Code did not try to bypass that check.

The builder then pasted the prizes page from their own browser on 4 December. Items 2, 3 and 4
and the Uniswap part of item 5 are now sourced from it. Still not read from source: the
info/details page (general judging criteria, video rules, any general network rule), so item 8
and the general-judging part of item 5 rest on CLAUDE.md and the Execution plan. The builder ticked
item 8 on that basis (4 Dec); it was not re-read from source by Claude Code.

## Setup prerequisites (Task List order 6, not feature work)

- Foundry 1.5.1-stable installed in the cloud session on 4 December, from the official GitHub
  release (`foundry.paradigm.xyz` is blocked here). Nothing project-specific created.
- Still open for the builder: Base RPC key in `.env` (`BASE_RPC_URL`), throwaway agent and owner
  keys with demo funds, microphone and screen recorder.
- Reading task (order 5) is "Doing" in Notion; its Answers page was revised 4 December.
- Update 6 Dec (#16.7.5): the Base RPC key was saved as a network secret of the cloud environment on
  4 Dec (`AI-USE.md`, 4 Dec 08:40 – 09:05); CI uses its own secret. No agent or owner key is read
  by the build: the signed local-fork controls use anvil's public development key, and the public
  deployment (#9) signs on the builder's machine. Demo funds, microphone and screen recorder are the
  builder's and are not recorded here.

## Source verification note (6 Dec 2026, #16.7.8)

The builder's independent review of 6 December (ChatGPT, relayed by the builder) reports checking
the official sources: the event details
(https://ethglobal.com/events/agenticmarkets/info/details: deadline 6 Dec 18:00 Amsterdam, video 2 to
4 minutes, at least 720p, no AI voiceover, no sped-up footage, five judging criteria), the rules
(https://ethglobal.com/rules: pre-existing work disclosed in the repository history, the video and
the description) and the prizes page (https://ethglobal.com/events/agenticmarkets/prizes: a direct
Uniswap protocol integration qualifies). Claude Code could not fetch ethglobal.com from the cloud
session (HTTP 403), so this note records the review's report, not a check from here. Follow-up: the
disclosure was added to the submission description; a line for the video is proposed for the
builder's approval (`docs/submission/ethglobal-form.md`, section 5). Approval of specific
pre-kickoff artwork stays open (not inferred from Classic eligibility).
