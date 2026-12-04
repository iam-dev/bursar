# Kickoff gate: first-hour compliance check

Tracks [issue #20](https://github.com/iam-dev/bursar/issues/20) and the Notion task
[Kickoff gate: first-hour compliance check](https://app.notion.com/p/4231bb1b70ea81df8a29d912b3f3a7ac)
(Task List execution order 7). Phase 1 feature work starts only after the builder has confirmed
every item below. Notion is the source of truth; this file collects the evidence in one place.

Compiled Friday 4 December 2026, 07:50 Netherlands time, by Claude Code from the Notion
records and the repository. Claude Code ticks nothing on the builder's behalf.

## Status per item

"Ticked in" lists the three records that carry the checklist: the Notion gate task (**T**), the
Execution plan section 4 (**P**) and GitHub issue #20 (**G**). They disagree; see "Record
mismatch" below.

| # | Item | Ticked in | Evidence | Still needed |
| --- | --- | --- | --- | --- |
| 1 | Classic track eligibility confirmed by ETHGlobal | T, P, G | Builder asked ETHGlobal and confirmed eligible, recorded 4 Dec ([gate task](https://app.notion.com/p/4231bb1b70ea81df8a29d912b3f3a7ac); [disclosure task](https://app.notion.com/p/4231bb1b70ea816eb1d3d67c12e10502), Done) | Nothing |
| 2 | Official deadline confirmed, working window calculated | P | [Kickoff-time task](https://app.notion.com/p/4231bb1b70ea81c3a00fc17744268090), Done: hacking began Thu 3 Dec 18:00, submissions due Sun 6 Dec 18:00 (Europe/Amsterdam), from the ETHGlobal schedule checked 2 Dec. Window below | Builder tick in T and G |
| 3 | Solo participation confirmed | T, P | [Apply task](https://app.notion.com/p/4231bb1b70ea8192a442ebe50368968c), Done: "Application accepted and solo participation confirmed". The task title still carries "Todo: Staking ETH" | Builder: is the ETH stake done? Not a gate item, but it may affect the application |
| 4 | Uniswap track requirements read: API, router version, files and forms | none | [Partner-track task](https://app.notion.com/p/4231bb1b70ea81a09b80e8e28d95d4af), Done, prize text read 2 Dec: any part of the Uniswap stack qualifies (API, v2/v3/v4 AMM, v4 hooks, other protocols); API not required; public repo, `FEEDBACK.md`, [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) with the `FEEDBACK.md` link; README links to exact lines; submissions audited. Router decided on the [Answers page](https://app.notion.com/p/42b1bb1b70ea8144a083d28dcd0ca759) (revised 4 Dec): Universal Router 2.1.2 on Base (`0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40`), single-hop exact-in, command `0x00` only; fallback SwapRouter02 `exactInputSingle`; Roles v2.1.1 mastercopy `0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5` | Builder: does the prize text restrict networks? The recorded summary does not mention one |
| 5 | Accepted deployment networks checked | none | **No record found.** Base is the planned network in CLAUDE.md and on the project home, but no note says ETHGlobal or Uniswap accepts Base for this event | Builder: check the event and prize pages (see "Not verified from source") |
| 6 | Repository created at kickoff; history starts here | T | `git log`: `30ea629` Initial commit, 3 Dec 18:37:09 +01:00, 37 minutes after hacking began. All commits since are documentation | Builder tick in P and G |
| 7 | AI-use log started (`AI-USE.md`) | T, P | `AI-USE.md` added in `e54a2f0`, 3 Dec 19:23 +01:00; Build log in use | Builder tick in G |
| 8 | Video and judging requirements re-read | none | Recorded in CLAUDE.md and Execution plan section 8: 2 to 4 minutes, own voice, at least 720p, no AI voiceover. Judging criteria in Execution plan section 1: Technicality, Practicality, Usability, WOW factor, Originality. Neither is dated or sourced to an official page | Builder: re-read the official rules and confirm these still hold |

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

The three checklists disagree:

| Item | Notion gate task (T) | Execution plan section 4 (P) | Issue #20 (G) |
| --- | --- | --- | --- |
| 1 Eligibility | ✓ | ✓ | ✓ |
| 2 Deadline | ☐ | ✓ | ☐ |
| 3 Solo | ✓ | ✓ | ☐ |
| 4 Uniswap requirements | ☐ | ☐ | ☐ |
| 5 Networks | ☐ | ☐ | ☐ |
| 6 Repository | ✓ | ☐ | ☐ |
| 7 AI-use log | ✓ | ✓ | ☐ |
| 8 Video and judging | ☐ | ☐ | ☐ |

Every item ticked in either Notion record (1, 2, 3, 6, 7) is supported by the evidence above.
Claude Code has not changed any of the three records. Once the builder confirms, all three
should carry the same ticks.

## Not verified from source

Claude Code tried to read the official ETHGlobal pages on 4 December (event, prizes, info and
rules). The cloud session's network blocked `ethglobal.com` at first. After the builder's environment
was changed to allow it, the site returned a Cloudflare bot check ("Just a moment...") to
automated requests. Claude Code did not try to bypass that check. So items 4, 5 and 8 rest on
the builder's earlier reading (2 December) and on CLAUDE.md, not on a fresh read today.

## Setup prerequisites (Task List order 6, not feature work)

- Foundry 1.5.1-stable installed in the cloud session on 4 December, from the official GitHub
  release (`foundry.paradigm.xyz` is blocked here). Nothing project-specific created.
- Still open for the builder: Base RPC key in `.env` (`BASE_RPC_URL`), throwaway agent and owner
  keys with demo funds, microphone and screen recorder.
- Reading task (order 5) is "Doing" in Notion; its Answers page was revised 4 December.
