# #16.7 Documentation audit corrections

Status: approved by the builder on 6 Dec 2026 (about 06:33, review relayed from ChatGPT): all six
audit groups, including the factual corrections to `CLAUDE.md`. Branch `task/16-docs-audit` from
`main` at `59290e2` (PR #65 merged). Documentation only: no product change, no dependency upgrade,
no architectural change, no new scope. `.env.example` is documentation.

## Source

A read-only audit on 6 Dec (three parallel checks: README against the code; `CLAUDE.md`,
`AI-USE.md`, `docs/kickoff-gate.md`, `docs/decisions.md`; the other public documents). Findings
were re-checked before this spec. The audit found no feature claimed that is not implemented, but
found wrong evidence links, a quickstart that fails from a clean clone, stale current-state text,
records that contradict themselves, and an error of Claude Code's own in PR #65.

## Builder-controlled (not changed here)

Design-tool attribution; the developer feedback rating; organizer approval of specific
pre-kickoff artwork (not inferred from Classic eligibility); hosting, public deployment, video
upload and feedback-form submission (not claimed until verified).

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 16.7.0 | This spec | committed | review |
| 16.7.1 | PR #65 corrections (`docs/submission/`) | re-pin reason corrected (the original `7d5cf24` link was valid); video script path; obsolete v0.3 review notes removed; video timing matches the rendered script; unsigned simulations, signed local-fork transactions and public-chain execution told apart; "Live judging" line sourced or removed; `uniswap-prize.md` decoding link | `git show <sha>:<path> \| sed -n` for each pinned link |
| 16.7.2 | README | evidence links point at the tests that show each claim (rejection attribution, signed fork controls); quickstart works from a clean clone including MCP dependencies; historical counts kept, current CI counts added with commit and run; route, status lines, attribution, link ranges, heading | fresh clone: the documented commands; link check |
| 16.7.3 | `CLAUDE.md` factual corrections | implemented architecture, confirmed decisions, kickoff gate done, Uniswap-only prize; every rule and constraint kept | diff review: only factual lines changed |
| 16.7.4 | Environment variables | every variable in `.env.example` checked against code and scripts; unused ones removed or marked; browser-public `VITE_` values and credential restrictions documented | `grep` per variable |
| 16.7.5 | Records | `docs/kickoff-gate.md` per-item table matches its reconciliation; `AI-USE.md` disclosure wording; timestamps recovered from commit times or marked uncertain; `docs/decisions.md` hosting note (Vercel config unchanged) | `git log` timestamps |
| 16.7.6 | Remaining minor corrections | `docs/WHY-BURSAR.md` leftover instruction; `video/README.md` wording; preset document internal note | review |
| 16.7.7 | Checks, AI-use row, PR | documentation checks and the app wording test pass; CI green; `AI-USE.md` row; PR with a checklist mapping every finding to its correction, evidence and validation, and an explicit unresolved list; historical PR #65 description corrected | CI; `script/check-feedback.sh` |

| 16.7.8 | Independent review amendments (review of PR #67 at `8ec76f5`, relayed by the builder, 6 Dec about 07:00): F1 four evidence mechanisms (the MCP agent uses Anvil impersonation, not a key); F2 MCP client configuration with absolute paths, tested; F3 VPS build from `main` with the SHA recorded, CSP checked against the current frontend; F4 registered-demo-Safe scope; F5 pre-kickoff disclosure in the public description and a proposed video line for builder approval (script unchanged); F6–F14 minor corrections; source note in `docs/kickoff-gate.md` | each finding corrected or a justified exception recorded on PR #67 | MCP stdio client run; Chromium CSP check; `script/check-feedback.sh`; app wording test; CI |

No `FEEDBACK.md` subtask: the Uniswap integration does not change (`FEEDBACK.md` is not edited).
