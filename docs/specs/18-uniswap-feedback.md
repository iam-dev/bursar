# Spec #18: Uniswap developer feedback (`FEEDBACK.md`)

Fri 4 December 2026. Issue [#18](https://github.com/iam-dev/bursar/issues/18) ("Complete partner
prize requirements"). This spec covers only the `FEEDBACK.md` part of #18 and the feedback form. The
README line links, the public repository and the prize selection stay on #18 for later work.
**Status: waiting for builder approval.** No work on `FEEDBACK.md` starts before approval.

## Intent

The Uniswap prize requires a `FEEDBACK.md` in the repository and the Uniswap Developer Feedback Form
submitted with a link to it (`docs/kickoff-gate.md`, item 4). The feedback should be useful to
Uniswap's developer-experience team: concrete things the builder observed while integrating
Universal Router 2.1.2 and Permit2, each backed by a file, test or record in this repository.

## Input

- A first draft written by ChatGPT (4 December), reviewed by Claude Code the same evening. Its facts
  checked out (router version, preset, fork block 65,890,000, 147 tests in 21 suites), but it was
  mostly generic, named evidence documents that do not exist, carried `utm_source=chatgpt.com`
  links, and stated an unrecorded reason for not using the Uniswap API.

## Scope

`FEEDBACK.md` at the repository root, with these sections:

1. **What we built with Uniswap:** Universal Router 2.1.2 on Base, command `0x00`
   (V3_SWAP_EXACT_IN) only, single hop, WETH to USDC fee tier 500, Permit2 with owner-held
   approvals, Safe + Zodiac Roles restricting the agent. Local Base fork at block 65,890,000; no
   public-chain deployment yet.
2. **What worked:** the per-hop price floor (`minHopPriceX36`) gives an external permission system
   one value to bound; `V3TooLittleReceivedPerHop(hop, price, minPrice)` returns its arguments,
   which made the floor rejection attributable; Permit2's `AllowanceExpired` and
   `InsufficientAllowance` decode cleanly.
3. **Friction, with evidence:**
   - errors returned directly in 2.1.2, not inside `ExecutionFailed`; no documentation found on
     when wrapping applies (`docs/spikes/05-simulation-decoding.md`);
   - the allow-revert flag (`0x80`) in the command byte must be pinned by any permission system
     (`test_everyNonZeroCommandRejected`);
   - two `execute` entry points (with and without deadline) to scope or block
     (`test_routerEntryPointsRejected`);
   - packed path `tokenIn ‖ fee ‖ tokenOut` compared byte for byte;
   - more than one calldata encoding is accepted for the permitted swap
     (`test/PresetCalldataMutation.t.sol`: 258 variants, 201 rejected, 33 failed inside, 24 the
     bounded swap);
   - after spending, ERC-20 and Permit2 approvals are consumed alongside the external allowance:
     refilling only the external allowance fails in Permit2 with `InsufficientAllowance`
     (`test_refillOnPresetStateNeedsTheApprovalsToo`); after the Permit2 expiry the swap fails
     with `AllowanceExpired` (`test_afterPermit2ExpiryTheSwapFailsDownstream`).
4. **Suggestions:** machine-readable command and input schemas per router version; documented
   error-wrapping rules with example revert payloads; reference negative tests (wrong recipient,
   extra command, allow-revert flag, other entry point); a lifecycle example of ERC-20, Permit2 and
   external spending limits across repeated swaps.
5. **Evidence:** links to the real files: `src/presets/UniswapV3SingleHopPreset.sol`,
   `src/sim/Classifier.sol`, `src/sim/KnownErrors.sol`, `docs/presets/uniswap-v3-single-hop.md`,
   `docs/spikes/04-router-spike.md`, `docs/spikes/05-simulation-decoding.md`,
   `docs/spikes/07-uniswap-preset.md`, `docs/spikes/07-testrun.txt`,
   `test/PresetCalldataMutation.t.sol`, `test/UniswapPreset.t.sol`.
6. **Limits:** local-fork evidence at one block; one router version, single hop, exact input, one
   pair; the price floor is not economic protection; not an audit.

**Not in scope:** README changes, new tests or code, Roles- or Safe-only findings (for example
`ParameterNotAllowed` carrying no index belongs to Zodiac, not Uniswap), the closing promotion and
tagline from the ChatGPT draft.

Wording follows CLAUDE.md: no "safe" as a claim, "secure", "guaranteed" or "maximum loss".

## Open questions for the builder

1. **Why not the Uniswap API?** Not recorded anywhere. Proposed sentence: "API routes can vary in
   commands and hops; a fixed Roles condition tree needs one exact calldata shape, so we called the
   router directly." Confirm, rewrite, or drop it.
2. **Your own experience.** Anything you hit yourself (docs, addresses, tooling) that the
   repository does not show? Only what you confirm goes in.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 18.1 | Spec | this file is committed and the builder has approved it | `git log --oneline -1 -- docs/specs/18-uniswap-feedback.md` |
| 18.2 | Write `FEEDBACK.md` | the sections above exist; every repository path it links exists; every named test exists; no `utm_` parameters; no banned words | `script` in the verify note below |
| 18.3 | Re-check cited numbers | test count and suite count in `FEEDBACK.md` match a run at the commit it cites, or the file cites the recorded run (`07-testrun.txt`) by name and commit | `forge test --fork-url $BASE_RPC_URL \| tail -1` |
| 18.4 | AI-use log | `AI-USE.md` has a row for ChatGPT (Notion checklist on task #43, first draft) and for Claude Code (review, spec, rewrite) | `grep -n "#18" AI-USE.md` |
| 18.5 | Builder review | builder answers the open questions and approves the text; draft status removed | builder records it on #18 |
| 18.6 | Feedback form | after merge to `main` and with the repository public, the builder submits the [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) with the `main` URL of `FEEDBACK.md` | builder records it on #18 and in Notion |

18.5 and 18.6 are the builder's; Claude Code does not tick them.

**Verify note for 18.2:**

```bash
grep -oE '\]\(\.?/?[^)#:]+' FEEDBACK.md | sed -E 's/^\]\(\.?\/?//' | while read -r p; do test -e "$p" || echo "missing: $p"; done
grep -oE 'test(Fuzz)?_[A-Za-z0-9_]+' FEEDBACK.md | sort -u | while read -r t; do grep -rq "function $t" test || echo "no test: $t"; done
grep -c 'utm_' FEEDBACK.md
grep -niwE 'secure|guaranteed|maximum loss' FEEDBACK.md
```

Every command prints nothing, except `grep -c` printing `0`.

## Ongoing

From now on, CLAUDE.md ("Keep `FEEDBACK.md` current") requires a `FEEDBACK.md` subtask in any task
that changes the Uniswap integration or produces a Uniswap-specific finding.
