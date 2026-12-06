# Spec #18: Uniswap developer feedback (`FEEDBACK.md`)

Fri 4 December 2026. Issue [#18](https://github.com/iam-dev/bursar/issues/18) ("Complete partner
prize requirements"). This spec covers only the `FEEDBACK.md` part of #18 and the feedback form. The
README line links, the public repository and the prize selection stay on #18 for later work.
**Status: approved by the builder with amendments, 4 December 2026 (late evening).** The builder
pasted a review made with ChatGPT and adopted its approval instructions; the amendments are applied
below. Work happens on `task/18-uniswap-feedback`, which the builder authorised.

## Intent

The Uniswap prize requires a `FEEDBACK.md` in the repository and the Uniswap Developer Feedback Form
submitted with a link to it (`docs/kickoff-gate.md`, item 4). The feedback should be useful to
Uniswap's developer-experience team: concrete things the builder observed while integrating
Universal Router 2.1.2 and Permit2, each backed by a file, test or record in this repository.

## Input

- A first draft written by ChatGPT (4 December), reviewed by Claude Code the same evening. Its facts
  checked out (router version, preset, fork block 65,890,000, 147 tests in 21 suites). What the
  review found, stated precisely (corrected after the builder's review, finding F7):
  - The draft's evidence list gave descriptive labels, not paths: "Router integration report",
    "Simulation and error attribution report", "Uniswap preset integration report", "Execution
    classifier", "Recorded test results". The underlying files exist
    (`docs/spikes/04-router-spike.md`, `docs/spikes/05-simulation-decoding.md`,
    `docs/spikes/07-uniswap-preset.md`, `src/sim/Classifier.sol`, `docs/spikes/07-testrun.txt`), but
    no file carries those names, so a reader could not follow them. The earlier wording "named
    evidence documents that do not exist" overstated this.
  - The draft body had no tracking parameters. `?utm_source=chatgpt.com` appeared in links of the
    ChatGPT message around the draft (the Notion task, issue #18 and the feedback-form link). The
    earlier wording placed them in the draft; that was wrong.
  - Several sections were generic, and the reason given for not using the Uniswap API was not
    recorded anywhere.

## Scope

`FEEDBACK.md` at the repository root, with these sections:

1. **What we built with Uniswap:** Universal Router 2.1.2 on Base, command `0x00`
   (V3_SWAP_EXACT_IN) only, single hop, WETH to USDC fee tier 500, Permit2 with owner-held
   approvals, Safe + Zodiac Roles restricting the agent. Local Base fork at block 65,890,000; no
   public-chain deployment yet. On the choice of router (builder's wording): "For the supported
   MVP, we integrated Universal Router directly to control the command and calldata structure used
   by the permission preset and its verification tests." No claim that the Uniswap API was
   evaluated or caused problems.
2. **What worked:** the per-hop price floor (`minHopPriceX36`) gives an external permission system
   one value to bound; `V3TooLittleReceivedPerHop(hop, price, minPrice)` returns its arguments,
   which made the floor rejection attributable; Permit2's `AllowanceExpired` and
   `InsufficientAllowance` decode cleanly.
3. **Integration considerations, with evidence** (all six kept; command flags and entry points are
   protocol features that a permission integration has to account for, not defects):
   - errors returned directly in 2.1.2, not inside `ExecutionFailed`; documentation on when
     wrapping applies was not found during our integration work
     (`docs/spikes/05-simulation-decoding.md`);
   - the allow-revert flag (`0x80`) in the command byte has to be pinned by a permission
     integration (`test_everyNonZeroCommandRejected`);
   - two `execute` entry points (with and without deadline) to scope or block
     (`test_routerEntryPointsRejected`);
   - packed path `tokenIn ‖ fee ‖ tokenOut` compared byte for byte;
   - more than one calldata encoding is accepted for the permitted swap
     (`test/PresetCalldataMutation.t.sol`: 258 variants, 201 rejected, 33 failed inside, 24 the
     bounded swap). Every accepted variant kept the bounded swap behaviour (input within the
     allowance, output to the Safe at or above the floor, nothing else moved); this is not
     presented as an exploit or a vulnerability;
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

**Not in scope:** README changes, new tests or product code, Roles- or Safe-only findings (for
example `ParameterNotAllowed` carrying no index belongs to Zodiac, not Uniswap), the closing
promotion and tagline from the ChatGPT draft. Cross-integration findings (Permit2 with Roles) are in
scope where they matter to Uniswap developers. The other #18 deliverables (README line links, public
repository, prize selection) stay on #18 for later work.

Wording follows CLAUDE.md: no "safe" as a claim, "secure", "guaranteed" or "maximum loss".

## Builder answers (4 December)

1. **Why not the Uniswap API?** Use the builder's sentence in section 1; make no claim about the API.
2. **Own experience.** Proceed from repository evidence only; the builder may add personal
   experience during review (18.5). Nothing is invented.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 18.1 | Spec | this file is committed and the builder has approved it | `git log --oneline -1 -- docs/specs/18-uniswap-feedback.md` |
| 18.2 | Write `FEEDBACK.md` | the sections above exist; every repository path it links exists; every named test exists; no `utm_` parameters; no banned words | `script/check-feedback.sh` exits 0 |
| 18.3 | Re-check cited numbers | the test and suite counts in `FEEDBACK.md` come from a new successful run, saved with its tested commit and fork block | `set -o pipefail; forge fmt --check && forge clean && forge test 2>&1 \| tee docs/spikes/18-testrun.txt \| tail -1` (fork block pinned in `src/config/BaseAddresses.sol`) |
| 18.4 | AI-use log | `AI-USE.md` has a row for ChatGPT (Notion checklist on task #43, first draft) and for Claude Code (review, spec, rewrite) | `grep -n "#18" AI-USE.md` |
| 18.5 | Builder review | builder answers the open questions and approves the text; draft status removed | builder records it on #18 |
| 18.6 | Feedback form | after merge to `main` and with the repository public, the builder submits the [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) with the `main` URL of `FEEDBACK.md` | builder records it on #18 and in Notion |

18.5 and 18.6 are the builder's; Claude Code does not tick them.

### 18.5 finalisation (builder, 6 December 2026)

The builder approved `FEEDBACK.md` with minor corrections and asked Claude Code to finalise it
through the normal review process: executive summary; approvals shared per owner, token and spender;
"no permission-boundary violation across the 258 tested variants" instead of categorical exploit
language; the fixed per-hop floor told apart from quote-relative slippage controls; Foundry evidence
told apart from inspector, interface and MCP evidence; allowance consumption scoped to the supported
preset; draft status removed; repository references and README integration links verified; test
results, feedback and limits kept. No new implementation or testing unless verification finds an
inconsistency. The form submission (18.6) stays with the builder.

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 18.5.1 | Apply the corrections | each correction above is in `FEEDBACK.md`; test counts unchanged; no draft status | `script/check-feedback.sh` exits 0 |
| 18.5.2 | Verify references | every relative link in `FEEDBACK.md` and `README.md` resolves; every pinned README line link shows the same code on `main`; integration-test counts cited from a recorded CI run on `main` | the checks in `docs/spikes/18-feedback-final.txt` |
| 18.5.3 | Records and review | AI-USE row; PR to `main`; the builder merges | PR link on #18 |

**Verify note for 18.2:** `script/check-feedback.sh` prints each problem (missing linked path,
missing named test, a `utm_` parameter, a banned expression) and exits non-zero if there is any.
It is reused by the ongoing rule below.

## Ongoing

From now on, CLAUDE.md ("Keep `FEEDBACK.md` current") requires a `FEEDBACK.md` subtask in any task
that changes the Uniswap integration or produces a Uniswap-specific or relevant cross-integration
finding. At submission (18.6) the builder records the submitted URL, the commit SHA of
`FEEDBACK.md` and the confirmation on #18 and the Notion task; later changes are compared with
that baseline.
