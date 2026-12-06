# Decisions

Decisions taken by the builder, with date and reason. Claude Code records them; it does not make them.

## 4 December 2026: Base is the deployment network (kickoff gate item 5)

- **Decision (builder):** keep Base (chain 8453) as the only deployment network. Ethereum mainnet is not adopted.
- **Evidence:** the Uniswap prize text names no network restriction (prizes page, 4 Dec). For general
  judging no network rule was found; Base is in the event's technology list, which is not an acceptance rule.
- **Residual risk:** an unstated general-judging network rule. Hedge: chain-specific addresses and
  fork settings live in one per-chain config, so a different network would be a config change and
  redeploy, not a rewrite.
- **Why not Ethereum first:** a scope change; much higher gas for repeated demo deployments, swaps and
  revocations; no technical gain (Universal Router, Permit2, Safe and Roles v2 exist on both).

## 4 December 2026: keep Universal Router 2.1.2 (spike #4)

- **Decision (builder, after reviewing PR #26):** keep Universal Router 2.1.2 on Base
  (`0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40`) with command `0x00` (single-hop exact-in) only.
  The SwapRouter02 fallback is not needed.
- **Evidence:** spike #4 fork tests at Base block 65,890,000: the agent's authorized swap succeeds
  through its Roles v2.1.1 role, and a changed-recipient swap is rejected by Roles with balances and
  allowance unchanged. See `docs/spikes/04-router-spike.md`.
- **Still open for the Phase 1 gate:** malformed and nested-calldata encodings (#6), decoded and
  attributable rejections (#5), competitive validation against Zodiac and UniClaw.

## 4 December 2026: mentor review, decisions on five suggestions

An ETHGlobal mentor reviewed Bursar on 4 December and suggested five ideas. The builder decided the
following. Scope remains frozen; no task, integration or feature is added.

1. **Realistic attack framing: adopted for presentation.** The existing negative controls are
   presented as what a compromised (for example prompt-injected) agent would attempt: the same swap
   with an outside recipient, or a call to an unapproved router. No prompt-injection system is built.
   The message: even if the agent is compromised, its transaction must still satisfy the independently
   enforced permission policy.
2. **Wrong-router control: already required, not a new task.** Issue #6's additional criteria (added
   3 December) cover wrong target, wrong function selector and a prohibited operation type. The
   wrong-target control uses an actual alternate router. Current state: `test/ApplyPreset.t.sol`
   checks the target restriction with the WETH contract as the unauthorized target
   (`TargetAddressNotAllowed`); the alternate-router test is still to be written under #6.
3. **Allowance refill boundaries: adopted within the existing cumulative-allowance fuzz task.** Use
   `vm.warp` to cover just before, at and just after the refill boundary, multiple periods, failed
   executions and the maximum refill balance. The refill-enabled fixture stays separate from the
   one-off allowance preset, which has refills disabled; the demonstration preset does not change.
4. **Drift: detection and manual re-verification stay in scope; no continuous monitoring.** When a
   configuration change is detected on refresh, the previous verification is no longer presented as
   current and re-verification is required; a detected permission mismatch gives "not verified". No
   event subscriptions, indexers or background services.
5. **EAS attestations and shareable evidence: future work only.** Not implemented for the hackathon.
   A later design would have to address attester identity, configuration hashes, evidence integrity,
   block identity, expiry and revocation; an attestation shows that a statement was published, not
   that it is correct or current.
6. **defi-kit: reference for preset structure and input to the competitive validation.** See the
   source note below. Not an originality claim.

**Priority for the 4 December feedback session:** show the working allowed swap and blocked swap,
labelled as local Base fork evidence, not a live deployment and not a completed overall role
verification.

### Source note for the Phase 1 competitive validation: defi-kit Uniswap v3 on Base

No competitive validation entry exists in this file yet; this note is its first recorded source.
The comparison with Zodiac's tooling and UniClaw is still open.

- **Finding:** in karpatkey's defi-kit, the Uniswap v3 protocol module exports a single action for
  Base, `deposit`. It grants token approvals to, and `increaseLiquidity`, `decreaseLiquidity`,
  `collect` and (when tokens are given) `mint` on, the Uniswap v3 position manager. The file contains
  no swap action and no swap router target.
- **Evidence:** `sdk/src/protocols/uniswap/v3/index.ts` at commit
  `88fe5c3ea8f0b587d4dcaa3a44a16a88b61da74` (repository HEAD on 4 December), read by Claude Code.
  The builder checked the documentation page <https://kit.kpk.io/learn/protocols/uniswap_v3/base>;
  that page could not be reached from the Claude Code session.
- **Limits:** this covers one file of one module at one commit. Other defi-kit modules, other
  chains, and other published Roles presets were not checked. Do not claim that Bursar introduced
  scoped Uniswap swaps or that no Zodiac preset supports them.
- **Use:** defi-kit is a reference for how a reusable, protocol-specific preset is structured and
  documented (#7). Differences from Bursar's experimental preset: approvals are inside the defi-kit
  preset and owner-held in Bursar's; Bursar's restricts a router swap with an input allowance and a
  per-hop price floor.

## 4 December 2026: C8b accepted for the Phase 1 gate with a documented limitation (#6)

- **Decision (builder, final review of PR #32):** the malformed-encoding control C8b (declared
  path length beyond the calldata) is accepted as sufficient fork-test evidence for the Phase 1
  gate, with the limitation below stated wherever it is shown. No further investigation.
- **What the fork test establishes:** the call is stopped inside Roles before it reaches the Safe
  or the router, nothing executes and the monitored state is unchanged. A declared length of `0x80`
  gets a decoded `ParameterNotAllowed`; `0x81`, the first whose slice ends beyond the calldata, gets
  a revert with empty data. This matches the unchecked calldata slice in `Decoder.pluck` at the
  pinned Roles commit.
- **Limitation:** no reason is decoded. Bursar's classifier reports C8b as **inconclusive**, and it
  must keep doing so; the control is never shown as an expected rejection or as verified.
- **Also accepted in the same review:** `CalldataOutOfBounds()` stays inconclusive in the
  classifier; `PathHead` attribution is word-level; the eight signed controls and the 93-test
  result; legacy gas pricing for the local fixture deployment in both scripts, including the
  change on `task/30-feedback-demo` outside that branch's original scope.
- **Not decided here:** the Phase 1 gate itself. The builder approves it after the merges.
- Evidence: `docs/spikes/06-fork-controls.md`, `test/StructuralControls.t.sol`.

## 4 December 2026: Phase 1 gate approved by the builder

- **Decision (builder, in the Claude Code session, about 21:20 Netherlands time):** the Phase 1
  gate ("a valid swap succeeds and the attacks revert for the right reasons") is approved. Phase 2
  may start.
- **Basis:** the merged #4, #5 and #6 evidence (`docs/spikes/04-router-spike.md`,
  `docs/spikes/05-simulation-decoding.md`, `docs/spikes/06-fork-controls.md`), with the C8b
  limitation recorded above. All of it is local Base fork evidence at block 65,890,000; none of it
  is a configuration match or an overall role verification.
- **Still open, not decided here:**
  - **End-of-Phase-1 decision point:** whether live simulation on arbitrary (pasted) Safes stays in
    scope. Claude Code recommended limiting live reads to the demo Safe; the builder has not yet
    answered that question.
  - **Phase 1 competitive validation:** the comparison with Zodiac's tooling and UniClaw is not
    written. Claude Code could not read `docs.zodiac.eco` (host not reachable from the session) or
    the UniClaw showcase page (HTTP 403) on 4 December, so no draft was made from unread sources.
- **Next:** #7, spec drafted in `docs/specs/07-uniswap-preset.md`, awaiting builder approval.

## 4 December 2026: end-of-Phase-1 decision, pasted Safes dropped for the MVP

- **Decision (builder, in the Claude Code session, about 21:25 Netherlands time (first written here as
  21:50, corrected from the commit log), sent as the outcome of an external review of the #7 summary):** live simulation on arbitrary (pasted) Safes
  is dropped from the current scope. Live reads are kept for the demo Safe only. Any other address
  gets "unknown" or "unsupported", never assurance.
- **Nature of the decision:** a deliberate scope restriction for the hackathon MVP, not a
  permanent architectural limit. Nothing in the code may assume the demo Safe is the only Safe
  there will ever be.
- **Effect:** cut-order item 2 starts at level B (live on the demo Safe only); the interface labels
  that level. #10, #12 and #33 are built for one known Safe plus the unknown path.
- **Competitive validation:** stays outstanding and does not block #7. No differentiation claim
  about Zodiac's tooling or UniClaw is made in the README, interface or video until the primary
  sources have been read and the comparison is recorded here.
- **#7:** the review's six amendments are in `docs/specs/07-uniswap-preset.md`; the builder allowed
  the branch `task/7-uniswap-preset`. Implementation waits for the builder's approval of the
  amended spec.

## 4 December 2026: #7 security gate (7.4r), conditional approval

- **Decision (builder, in the Claude Code session, about 21:50 Netherlands time, sent as the
  outcome of an external review of the gate report):** conditional approval to proceed with
  subtasks 7.5 and 7.6. It is **not** final acceptance of #7 and not a merge approval; the builder
  decides those on the pull request.
- **Conditions:** `assignRoles` becomes the last owner call; the deployment preconditions (fresh
  role key, no shared allowance key, no other agent roles or execution privileges, correct Roles
  module configuration) are documented for #9 and #10, and unexpected permissions must prevent a
  successful configuration verification without Bursar revoking existing owner grants; the
  bytecode provenance evidence is accepted with its limits stated; the zodiac-core signed-module
  relay path is reviewed and regression-tested before final acceptance; the preset document keeps
  permission bounds apart from economic protection; `conditionsHash` is a condition-tree
  fingerprint only and #10 must not treat a matching hash as an overall match.
- **How each was handled:** `docs/specs/07-uniswap-preset.md`, "7.4r gate outcome".
- **Open for the builder:** reproducible source-to-bytecode verification of the Roles mastercopy
  is to be tracked separately. It is not on the task list and no issue was created for it, because
  scope is frozen; the builder decides whether and where to track it.
- **No public-chain broadcast is authorised** by this decision; none was made.

## 4 December 2026: #7 final implementation review, accepted in principle

- **Decision (builder, in the Claude Code session, about 22:05 Netherlands time, sent as the
  outcome of an external review that read the repository at `f89237d`):** #7 is accepted in
  principle; four items before merge; merge approval is still to come.
- **Items:** commit the non-canonical calldata mutation tests; ERC-1271 contract agents are
  outside the MVP, the supported agent is an externally owned account and #9 and #10 fail closed
  on anything else; a separate non-blocking post-MVP issue for reproducible Roles
  source-to-bytecode verification (issue #37); a clean verification run on the final revision
  with the commit recorded.
- **Not changed:** the preset's functional scope. No further pairs or router versions.
- **Still outstanding, not blocking:** competitive validation. **No public-chain broadcast is
  authorised.**

## 4 December 2026: Phase 1 security-gate checklist reconciled; items 15 and 16

- **Context:** the "Phase 1 security gate" checklist on Notion task 25 (20 proposed acceptance
  tests) still said none had been run. Claude Code mapped it to the merged #4, #5 and #6 evidence
  at the builder's request: 15 items ticked with their evidence; cumulative spending (Phase 2,
  "Fuzz test: cumulative allowance") and revocation (Phase 3, "Role revocation flow") stay open;
  the fallback's `sqrtPriceLimitX96` item does not apply (fallback not activated).
- **Item 15, another pair's allowance key or a weaker floor (builder decision, after an external
  review made with another AI tool):** add a cross-role isolation regression. Two roles with
  distinct allowance keys and different owner floors, both held by the agent. Path substitution
  and a weaker floor are tested separately, so one rejection cannot mask another; positive
  controls for each role where a viable execution fixture exists; allowance isolation (an
  exhausted role A stays rejected while role B has allowance left; a role A swap leaves role B's
  allowance unchanged); each rejection asserted with its specific Roles status and unchanged state.
  No new trading functionality. Within one role, the allowance key and owner floor are fixed by the
  role's rules; the per-hop floor in the calldata is supplied by the agent and bounded below by the
  owner floor.
- **Where it goes:** #7 (PR #36) was merged before the amendment could be added. Proposed home:
  the #8 cumulative-allowance spec, which already concerns allowance behaviour. At the time of this entry the
  home was for the builder to confirm. **Confirmed later the same day: done in #8 as subtask 8.5
  (next entry; merged with pull request #38).**
- **Item 16, both directions with different decimals:** outside the verified MVP scope; not
  passed. Execution-tested: WETH (18) → USDC (6). Shown at configuration level only: another
  pair's condition tree (#7.3). Not execution-verified: the reverse direction and any other pair.

## 4 December 2026: item 15 (cross-role isolation) goes into #8

- **Decision (builder, in the Claude Code session, about 22:40 Netherlands time, with the approval
  of the amended #8 spec):** the cross-role isolation regression (item 15 of the Phase 1
  security-gate checklist) is done in #8, as subtask 8.5.
- **Earlier record:** the requirement itself was recorded on 4 December on branch
  `claude/peaceful-hawking-hd80oq` (commit `02d8e26`), which named #8 as the proposed home and
  left the confirmation to the builder. That entry was brought onto `main` afterwards and is the previous
  one in this file; the two describe the same decision.
- **Scope:** test coverage only. Two roles on one agent is not a supported configuration (preset
  precondition 3). No change under `src/`; the preset's allowance stays one-off.

## 4 December 2026: #8 accepted in principle after the builder's implementation review

About 23:20, the builder sent a review of pull request #38 at `d0f81a8` (made with ChatGPT, which
read the pull request, the changed files, issue #8 and the CI status; it did not run the tests,
audit the Roles source or read the Notion mirror). Decision: **#8 is accepted; no further
allowance testing for the hackathon.** Merge, the two acceptance boxes on issue #8 and closing the
task are the builder's.

Non-blocking observations, recorded and **not** acted on (no test changes after the review):

1. `_probe` in `test/AllowanceSequenceFuzz.t.sol` evaluates whether the exact amount is viable
   after the probe call, when the Safe's WETH has already fallen. With the funded fixture
   (100 WETH) the answer is the same; evaluating it before the call would be cleaner.
2. After an owner reset inside a sequence, the preceding bound is checked but the three
   agreements (`_afterStep`) are not run on the new state until the next step. The reset is
   covered by `test_partialSpendThenOwnerReset`.
3. `testFuzz_crossRoleSequence` still bounds its fuzz inputs directly, so amounts lean small.
   The deterministic tests exhaust both budgets.
4. The statements on zero input and on arithmetic lock-out hold for the tested configurations
   and arithmetic conditions, not categorically.

Carried to #10 (added to the issue as criteria; they add no scope):

- The stored allowance balance is not necessarily the effective allowance.
- An arithmetic panic is not an expected allowance rejection; such a configuration stays unverified.
- Approvals and funds are shared across roles; alternative authority paths are considered.
- A periodic refill configuration, or more than one role for the agent, is unsupported: the
  inspector fails closed ("unknown"). **No general periodic-allowance calculator in the MVP.**
- The production preset stays one-off.

Pending, not done here: the `FEEDBACK.md` maintenance rule from #18 (pull request #39, not merged
at the time of writing). After it is merged, add the finding that a second preset for the same
Safe, input token and router overwrites the ERC-20 and Permit2 approvals (separate Roles
allowances do not make separate approval budgets;
`test_secondPresetOverwritesTheSharedApprovals`), and refresh the test count to the recorded
206-test run. The Roles-only overflow findings stay out of the Uniswap feedback.

No continuous watching of the pull request. Next: #9 (deployment), then #10 (inspector). The
Phase 1 competitive validation remains outstanding.

## 4 December 2026: `/simplify` cleanup of the #6 to #8 code approved (`ad1db50`)

The builder invoked `/simplify` directly on the merged #6, #7 and #8 code (pull requests #32,
#36, #38). Claude Code applied the cleanup in commit `ad1db50` on `claude/focused-franklin-it3w6u`.
The builder reviewed that commit with ChatGPT, confirmed GitHub Actions green on it, and
approved the cleanup. The skipped changes (one copy of the demo parameters and `SwapLayout` next
to the product preset, a cached positive-control baseline, merged approval setups, a shared shell
library for the two fork scripts, moving base contracts into `test/utils/`) stay skipped.

- **One-time workflow exception.** The cleanup ran without a spec in `docs/specs/` and without a
  `task/<issue>-<slug>` branch, because the builder invoked `/simplify` directly. This is a
  one-time exception; the spec-first, task-branch and per-subtask commit rules in `CLAUDE.md` are
  unchanged.
- **Unchecked memory helpers stay test-only.** `_word` and `_setWord` in
  `test/utils/SafeRolesFixture.sol` read and write memory without a bounds check. They stay in
  test code and are not moved into `src/`. The classifier keeps its own bounds-checked reader
  (`src/sim/Classifier.sol`, `_word`).
- **Status decoding: remaining observations, non-blocking.** The ConditionViolation status is
  still checked in slightly different ways across the tests: `PresetNoOverlap` and
  `CrossRoleIsolation` compare the full status word after a length check (36 and 68 bytes);
  `StructuralControls` truncates the word to `uint8` without a length check; `ControlBase` checks
  the status through the classifier's decoded arguments. None changes a result; left as is.
- **No further cleanup before submission.** No additional cleanup, refactoring, performance
  optimisation or test expansion is authorised, and no further `/simplify` cycle runs unless the
  builder asks for one. The existing test infrastructure is frozen.
- **No `FEEDBACK.md` update.** The Uniswap integration and the recorded findings are unchanged.

Next, after the builder merges: #9 (deployment), #10 (inspector) and the functional
demonstration. Deployment fingerprints are established from the final merged revision.

## 5 December 2026: #9 deployment spec conditionally approved; decisions and safeguards

The builder forwarded an independent ChatGPT review of the #9 spec draft (`6d45522`): conditional
approval, with seven required amendments. Claude Code amended `docs/specs/09-deploy-base.md`
accordingly. The review's own "response to Claude Code" was forwarded with its two address
placeholders unfilled, so the addresses are still open.

- **Who broadcasts:** the builder, locally, signing with an encrypted Foundry keystore. No signing
  key is placed in the cloud session; that option is removed from the spec.
- **Owner and agent:** two distinct throwaway externally owned accounts generated and held by the
  builder. **Public addresses not yet supplied**; the rehearsal (9.2) waits for them.
- **Demo funds:** 0.03 WETH, transferred last. **Preset:** `demoParams()` unchanged (authorized
  input 0.05 WETH one-off, floor 1,000 USDC per WETH). **Permit2 expiry:** 30 days, fixed as an
  absolute timestamp in the deployment manifest.
- **Branch:** `task/9-deploy` may be created and pushed.
- **Safeguards added to the spec:** the wrong-chain claim withdrawn (chain ID, code hashes and a
  typed address do not identify Base mainnet; separate rehearsal and broadcast configuration and a
  two-endpoint comparison instead, with the stated limit that an endpoint cannot be
  authenticated); no automatic recovery (stop, keep receipts, report; recovery or a new salt needs
  separate approval); one hashed deployment manifest that rehearsal and broadcast both bind to;
  Safe execution success checked by event and state, not by receipt status alone; dependency
  fingerprints expected and observed; a pre-membership gate on Safe and Roles state; a positive
  control executed on the rehearsal fork; funds last; a wider deployment record with large
  integers as strings.
- **Authorization:** 9.1 may be implemented; 9.2 may be rehearsed once the addresses are supplied.
  **No Base mainnet broadcast is authorized.** After the rehearsal the builder reviews the
  manifest, its hash, the check results, predicted addresses, estimated cost and maximum spend,
  and gives a separate explicit authorization. No positive-control swap on mainnet in #9.
- No further refactoring or scope change. #10 stays independent of the deployment record.
  `FEEDBACK.md` gets the deployment status only.

## 5 December 2026: #9 deferred; #10 started first

- **Decision (builder, in the Claude Code session, about 01:05 Netherlands time):** #9 is
  deferred because the builder has no access to the mainnet wallet for now; work continues with
  #10. #9 stays open on `task/9-deploy` (9.0 and 9.1 implemented with the review amendments at
  `175dc04`; 9.2 waits for the owner and agent addresses; no broadcast authorized).
- **Effect on #10:** built and tested against Safes deployed on a local fork of Base. Its
  done-when ("matches preset on the demo Safe") is met on the fork until #9 deploys; the inspector
  is then run on the mainnet demo Safe.
- **Effect on the cut order:** none decided. "A working deployment" is on the never-cut list;
  #9 must still be completed before submission.

## 5 December 2026: #10 inspector spec conditionally approved

- **Decision (builder, via a forwarded ChatGPT review of the spec at `1504416`):** conditional
  approval; implementation may start after eight amendments, with no further approval round for
  them. Recorded in `docs/specs/10-inspector.md`.
- **Approach:** TypeScript + viem + Vitest for the inspector; Solidity for fixtures and
  storage-layout reference tests; no Foundry at run time. Not a choice of interface framework.
- **Scope:** only registered demonstrations can receive "matches preset"; an unregistered Safe is
  "unknown" even when identical. Test fixtures are registered through a test-only registry.
- **Amendments:** event-history completeness from the module's creation with stated provider
  assumptions (second provider for a public-chain demonstration); replay semantics from the pinned
  Roles source; fixed configuration separated from mutable operational state, with operational
  limits shown prominently; expected identities from the registration and literals, never from the
  inspected state; exact owner set and threshold; allowance-key independence across other roles;
  block-hash-pinned reads; fingerprints aligned with #9.
- **Branch:** `task/10-inspector`, started from `main` without the #9 draft spec.
- #9 stays deferred and outstanding. No public broadcast is authorized. No interface, allowance
  calculator, arbitrary Safe support or unrelated refactoring.

## 5 December 2026: PR #42 (#10 inspector) conditionally approved; three corrections

The builder forwarded a ChatGPT review of PR #42 at `36320ba`: conditional approval of the
inspector, with three corrections before merge (made as #10.7): other roles' stored condition
bytes (unknown unless the tree is the preset's and its stored bytes equal the literal; the agent's
membership read from storage for every discovered role); stored versus effective allowance
(effective only for the one-off form, otherwise unknown; no periodic calculation); complete 32-byte
storage words only. Fork-based #10 evidence is accepted in principle; public-chain acceptance stays
open until #9 is deployed and inspected. After the corrections and green CI, #10 stops growing and
#11 (interface) is next. The cherry-picked commit message and the corrected times stay as they are.

Carried forward:

- **#9 public acceptance (before registering the mainnet demonstration):** two independent RPC
  providers; both report Base and agree on the inspected block's number and hash; identical Roles
  histories; block-hash-pinned historical reads supported; registry entry from the approved
  deployment; public-chain inspection evidence recorded separately from fork evidence. The current
  code compares two histories but does not yet check that the second provider is distinct or on
  the same block hash.
- **#13 revocation:** revoking a target does not delete its stored function scopes; they take
  effect again if the target is scoped again (`target-revoked` and `rescoped` fixtures). Revoking
  effective authority and deleting stored configuration are different things.
- Non-blocking, not done now: the Permit2 nonce in the operational state; the interface must take
  each check's status and the reasons as authoritative, not its detail text.


## 5 December 2026: #10 simplification approved and #10 frozen; #11 stack chosen

The builder reviewed the `/simplify` commit `34b8b4e` on PR #42 and approved it without further
amendments. CI is green and GitHub reports the PR mergeable. The builder handles the merge and
acceptance. Accepted: the shared helpers, the pinned literals, the dead-code removal and the
consolidation of the duplicate test (43 to 42 tests, with the substantive assertions kept). The
skipped optimisations (parallel or cached reads) are appropriate. **#10 is frozen:** no further
simplification, refactoring or test expansion.

For #11 the builder prefers **Vite + React + TypeScript + viem**, unless a concrete server-side
requirement justifies Next.js. The spec comes before any scaffolding. The interface reuses the
existing inspector and schema, and the priority is a polished, understandable demonstration of the
three evidence results. Spec: `docs/specs/11-interface.md` (draft, with four open questions).
Competitive validation remains outstanding.

## 5 December 2026: #11 interface spec conditionally approved

The builder reviewed the reported #11 draft and approved it with amendments F1 to F7 (recorded
evidence from actual runs with its provenance; no combination of recorded and unrelated live
evidence; every named control required; stale results cleared and late answers ignored; the
recorded demo works without Base RPC; acceptance only after an incognito test of the published URL;
the brand guide within the kickoff rule). Answers: recorded local-fork results on the public URL
while #9 is deferred, clearly labelled; Vercel static hosting deployed by the builder; RPC candidates
`https://mainnet.base.org` and `https://base-rpc.publicnode.com`, to be tested, not assumed;
`task/11-interface` may be pushed; the overall verification rule is implemented and tested in #11.
Order of work: recorded demo and static build first, then the interface, live reads, error states
and hosting. An RPC failure is escalated without blocking the recorded demo. #9 stays outstanding;
no mainnet broadcast is authorized. Competitive validation remains outstanding.

## 5 December 2026: PR #43 (#11 interface) provisionally accepted; acceptance open

The builder reviewed the implementation report of PR #43 (a review of the report, not a source
audit). Implementation provisionally accepted; final acceptance open, #11 stays in Doing, and
PR #43 is not merged yet. Review points: R1 identity mismatches (chain, block, role, agent,
source) never verify, with a negative test each; R2 public RPC compatibility stays unverified
until tested from the deployed browser origin; R3 the recorded designation is visible without the
expand; R4 no earlier positive result survives a failed, timed-out or superseded request; R5 11.7
stays open until the builder's Vercel deployment and incognito test, with URL, commit and results
recorded; R6 after #42 is merged, `main` is merged into #43 without rebasing, CI rerun and the diff
checked; R7 the timestamp correction is acceptable and the 62-minute commit interval is recorded as
a minor deviation, with no history change. R1, R3 and R4 were done as #11.8. No scope expansion, no
mainnet transaction.

## 5 December 2026: PR #43 corrections accepted; #11 frozen; hosting on the builder's VPS

The builder reviewed commit `248a2c1` (#11.8) with green CI: R1, R3 and R4 accepted without
amendments, R7 accepted as documented, no history change. The #11 implementation is frozen except
for deployment or integration blockers. The builder merges PR #42, deploys, and runs the incognito
acceptance test; R2, R5 and R6 stay open until their evidence is recorded. After #42 is merged,
`main` is merged into `task/11-interface` without rebasing, the PR diff is checked and CI rerun.
**Hosting:** the builder uses a VPS instead of Vercel. Deployment notes for a static VPS host
(build, nginx or Caddy over HTTPS, a Content-Security-Policy limited to the two RPC candidates,
checked against the built page) are in `docs/specs/11-interface.md`. An unregistered live read
establishes basic connectivity only; historical RPC compatibility stays outstanding until the
public demonstration is registered and inspected (#9). Next: the #12 spec, built on the typed
verification rule and evidence schema. #9 and competitive validation remain outstanding; no mainnet
broadcast is authorized.

## 5 December 2026: #12 specification conditionally approved

- **Decision (builder, external review made with ChatGPT, sent in the Claude Code session after
  15:49 Netherlands time):** level C (recorded local-fork evidence) now; level B only after #9 and
  successful live compatibility checks. Control calldata from the existing Solidity builders and
  classification from the existing Solidity classifier; no second encoder or classification engine.
  A recorded result may show "verified within scope" only when the existing rule passes, with "At the
  recorded local-fork block only" on the verification card itself. `task/12-execution-evidence` may be
  pushed.
- **Amendments F1 to F5** (four outcomes only; one recording run for configuration and execution;
  same read-only starting state, simulated-from-agent distinguished from signed; differential
  attribution and the allowance-key check; reproducible records rendered, not re-derived) are in
  `docs/specs/12-execution-evidence.md`.
- **Unchanged:** the VPS hosting change is accepted; public deployment acceptance stays outstanding
  under #11. After #42 merges, #43 then #12 are reconciled with main by merge, without rebase. #9 and
  competitive validation remain outstanding; no private key and no mainnet broadcast are authorized.

## 5 December 2026: Phase 1 competitive validation accepted for the hackathon scope

- **Decision (builder, external review made with ChatGPT, sent in the Claude Code session at about
  22:25 Netherlands time):** the competitive assessment drafted by Claude Code is accepted with
  wording amendments. Competitive validation is sufficient for the hackathon submission; it does not
  establish market exclusivity or commercial demand, and neither is claimed. No product change, no
  added integration and no further competitive research cycle. Feature freeze stays in effect.
  `task/competitive-validation` is authorized as a documentation-only branch.
- **Positioning:** Bursar is complementary infrastructure on top of Zodiac, not an alternative.
  Its differentiation is an integrated verification workflow, not new permission enforcement,
  inspection or simulation. Safe holds the funds, Zodiac Roles defines and enforces delegated
  authority, Uniswap provides the supported financial action, and Bursar makes supported permission
  evidence understandable and usable by operators and agents.

### Sources, versions and limitations

| Source | Version read | Read by |
| --- | --- | --- |
| Zodiac docs: [Roles overview](https://docs.zodiac.eco/developers/roles), [Permission an AI agent](https://docs.zodiac.eco/developers/roles/ai-agents), [Execute as a role member](https://docs.zodiac.eco/developers/roles/execution), [Security](https://docs.zodiac.eco/developers/security) | Pages marked "Last updated on December 4, 2026", fetched 5 December | Claude Code (full text); the builder cross-checked the indexed pages, several could not be retrieved directly |
| UniClaw source, [lucasespinosa28/uniclaw](https://github.com/lucasespinosa28/uniclaw) | Commit `d7d4033ef07b84e9f1bb823904302e84bbac7cff` (7 February 2026): `README.md`, `app/lib/roles.ts`, `app/lib/constants.ts`, `skill/uniclaw/index.js`, `scripts/test-swap.ts`, `.github/workflows/ci.yml` | Claude Code (code read, not run) |
| UniClaw submission, [ETHGlobal HackMoney 2026 showcase](https://ethglobal.com/showcase/uniclaw-4r2mh) | As shown on 5 December | The builder (the page refuses automated readers from the Claude Code session) |

- `github.com/uniclaw-dev/uniclaw` shares the name but is an unrelated Slack-to-terminal agent
  router with no Safe, Roles or Uniswap code; it is not compared.
- Limitations: no competitor was run or tested; the UniClaw findings describe the one pinned
  implementation read; the earlier research leads (Leash, Mandate Agents and others) were not
  verified and are not compared; originality is not proven exhaustively; commercial demand is not
  validated.

### Material overlap, acknowledged

- **Zodiac.** "Permission an AI agent" recommends a dedicated agent role, recipients pinned to the
  Safe, allowances, testing against the real role on a fork or testnet (each `ConditionViolation`
  treated as a permission decision), monitoring and a prepared, rehearsed revoke. The execution page
  documents the Roles errors and `ConditionViolation` statuses. The Zodiac App shows, builds,
  compares and applies permissions and compares a recorded call against current permissions.
  Permission enforcement, inspection, comparison, simulation, allowances, parameter restrictions and
  revocation are existing Zodiac capabilities that Bursar reuses or builds on.
- **UniClaw** is a meaningful technical precedent: Safe, Zodiac Roles, Uniswap and an agent-facing
  execution interface. In the pinned implementation read, the role is configured with
  `scopeTarget` and `scopeAllowFunction(role, router, exactInputSingle, 0)` on Roles v1
  (`app/lib/roles.ts:136-146`), with no parameter conditions or allowances in that code; the
  recipient and minimum output are set by the agent CLI (`skill/uniclaw/index.js:333-343`). This
  describes that implementation only. It is not a claim that UniClaw is insecure or that other
  implementations lack these capabilities.

| Dimension | UniClaw (commit `d7d4033`) | Bursar |
| --- | --- | --- |
| Primary purpose | Delegated agent trading | Financial permission verification |
| Enforcement | Zodiac Roles v1 | Zodiac Roles v2, mastercopy 2.1.1 |
| Swap integration | SwapRouter02 `exactInputSingle` | Universal Router |
| Demonstrated network | Sepolia | Local Base fork (block 65,890,000); public Base pending #9 |
| Permission design | Function-level restriction in the code read | Parameter conditions and a cumulative input allowance; approvals owner-held |
| Primary demonstration | The agent executes a restricted swap | Inspect, test, verify, replan, detect drift and revoke on the local fork |

### What Bursar adds (accepted)

Demonstrated Bursar capabilities, not claims that no other product offers them:

1. **Exact preset matching:** inspect a supported role at a stated block and distinguish "matches
   preset", "permission mismatch" and "unknown".
2. **Reproducible execution evidence:** positive and negative controls at a stated block, with
   expected outcomes established by decoded reasons and an explicit "inconclusive" state.
3. **Explicit verification criteria:** configuration match, execution evidence and overall role
   verification kept separate, with the scope-of-claim checks (owners, modules, other roles).
4. **A concrete financial permission preset:** bounded Uniswap input authority and swap parameter
   restrictions enforced onchain.
5. **Agent-consumable evidence:** two read-only MCP tools (#33) and a deterministic, goal-driven
   agent (#14) that receives a decoded rejection, revises its plan, executes a permitted swap and
   then makes a no-trade decision (`mcp/evidence/agent-transcript-d65a7e4.json`, local fork).

### Unresolved and limits, kept explicit

- Contributions 1 to 3 are workflow on top of Zodiac's published practice, not new enforcement.
- Roles conditions check calldata, not economic outcomes. Bursar's configured minimum-price
  condition and the router's own checks must be distinguished from any broader protection against
  trading losses, which Bursar does not provide. Zodiac recommends order-based venues (CoW Protocol)
  for agents; Bursar uses a Uniswap router swap.
- No exhaustive originality claim, no validated commercial demand, no wallet-security certification
  and no guarantee against trading losses.
- Related check: Zodiac's Security page names Roles mastercopy 2.1.0 as vulnerable (June 2026) and
  2.1.1 as the version to deploy; Bursar pins 2.1.1 (`src/config/BaseAddresses.sol:13`,
  `inspector/src/literals.json:20`).

### Wording for the README, interface and video

| Avoid | Use instead |
| --- | --- |
| First financial permission verifier | A specialized financial permission verifier |
| Zodiac cannot verify permissions | Bursar builds on Zodiac's permission infrastructure |
| Guarantees restricted agents are safe | Tests supported restrictions within a defined scope |
| Prevents trading losses | Verifies supported input limits and swap conditions |
| Continuous drift monitoring | Detects permission changes on inspection |
| Proven commercial demand | Commercial demand remains unvalidated |

- **Video:** the closing segment "why Zodiac alone does not show this" is replaced by "What Bursar
  adds to existing permission infrastructure". Approved narration for the final 25 seconds:
  "Safe holds the funds. Zodiac Roles enforces the permissions. Uniswap provides the financial
  action. Bursar brings configuration inspection, reproducible execution tests and explicit
  verification criteria together in one workflow, accessible to both treasury operators and
  autonomous agents through MCP. When permissions change, earlier verification no longer applies.
  Bursar. Verify before you delegate."
- Evidence for the drift sentence (corrected 5 December at the builder's review of PR #50; an
  earlier note here wrongly said #15 was not done): permission drift (#15) is implemented, reviewed
  and merged through PR #48 (merge commit `c7c3039`). The recorded before-and-after replay
  `app/src/recorded/drift.json` shows "permission mismatch" after the owner raised the role's
  allowance, so the earlier verification no longer applies (spec `docs/specs/15-permission-drift.md`,
  test `test/PermissionDrift.t.sol`). This is local-fork evidence only (upstream Base block
  65,890,000); not public Base. Issue #15 stays open until the builder closes it. The approved
  narration is unchanged.

### AI assistance

Claude Code read the Zodiac pages and the UniClaw source, drafted the comparison and recorded this
entry. The review and the decisions are the builder's, made with ChatGPT. Session recorded in
`AI-USE.md`.

## 6 December 2026: Prize selection, Uniswap Foundation only (#18)

- **Decision (builder):** apply for one partner prize, the Uniswap Foundation. ENS is not entered and
  its integration is cut from the hackathon scope; the other optional #19 features (result export,
  multiple roles) are deferred.
- **Why not ENS:** Bursar has no ENS integration. #19 is P2, first on the cut order, and may start
  only after every P0 gate passes; #9 (deployment) has not. An ENS entry could not explain an
  integration that exists.
- **Intended form selections (builder):** "Building from Scratch" and "Top 10 Finalist & Partner
  Prizes". These are the builder's intended submission choices, not confirmed eligibility.
- **Still open:** disclosure of the pre-kickoff planning and branding work to ETHGlobal, and
  ETHGlobal's answer on Classic track eligibility (`AI-USE.md`, "Disclosure status"). Choosing
  "Building from Scratch" is not evidence that the organizers approved eligibility.
- **Uniswap prize work:** `FEEDBACK.md` refreshed (18.8), applicability paragraph in
  `docs/submission/uniswap-prize.md` (18.9). The builder reviews `FEEDBACK.md` (18.5) and submits the
  Uniswap Developer Feedback Form (18.6). Spec: [`docs/specs/18-prize-selection.md`](specs/18-prize-selection.md).

## 6 December 2026: #16 approved; #34 designed and deferred; #19 not approved

Builder's review of the draft specs, about 03:25 Netherlands time.

- **#16 polish pass:** approved with amendments F1 to F3 and a one-hour timebox, on
  `task/16-polish` from `main`. 16.3 (five-second test) stays open until the builder runs it.
- **#34 npm package: design accepted, implementation deferred.** Finding: the unscoped npm name
  `bursar-mcp` is taken by an unrelated project (versions 0.1.0 to 0.3.0, 28 September to 2 October
  2026, another maintainer, a different product), checked with `npm view bursar-mcp` on 6 Dec about
  03:20. Decisions: D1 a package scoped to the builder's npm account; D2 the obsolete Friday
  placeholder requirement is removed; D3 recorded mode only, with the existing local-install fallback
  kept. Nothing is implemented or published now; no npm credentials are supplied. Planning record:
  [`docs/specs/34-npm-package.md`](specs/34-npm-package.md).
- **#19 optional P2: not approved, no waiver.** JSON export and multiple roles stay deferred; ENS
  stays cut; the P0 gate and the prize decision above are unchanged. Planning record only:
  [`docs/specs/19-optional-p2.md`](specs/19-optional-p2.md).
- **After #16:** optional development stops. Priorities: #9, #11, #21, #18, eligibility
  confirmation, #22. The feature freeze stays; no public transaction or npm publication is
  authorized.

## 6 December 2026: Live Three.js hero on the front page (#57), reversing the #55 exclusion

- **Decision (builder):** put the live Three.js replay of the recorded agent run, with a static
  "Recorded execution evidence" panel, on the front page ("No I want 3js!"). This reverses the #55
  decision "Three.js: excluded; no new runtime dependency in `app/`", for the front page only.
- **Overridden advice:** an external review (ChatGPT, sent by the builder) recommended shipping only
  the evidence panel and deferring Three.js until #9, #11, #21 and #22 are done. The builder chose
  the full scope; the review's wording correction (W1: "Allowance exceeded: rejected in simulation.
  Nothing is sent.", since "permission mismatch" is a configuration verdict), its CTA advice (keep
  "Explore the recorded demo →") and its advice to keep the Remotion files were adopted.
- **Limits:** `three@0.187.0` is fetched only by the front page, as a separate chunk; the inspector
  routes never load it (checked in a browser). Without WebGL, on a failed chunk or a lost context, the
  #55 Remotion hero is shown. Bursar is drawn beside the execution path: it verifies in simulation;
  Zodiac Roles enforces. Every panel value is bound to the transcript by test. Presentation only; no
  change to the inspector, the verification engine or the evidence.
- **Cost:** about 139 kB (gzip) more JavaScript on the front page, loaded after first paint.
  Spec: [`docs/specs/57-threejs-hero.md`](specs/57-threejs-hero.md); checks: `docs/spikes/57-checks.txt`.

## 6 December 2026: Classic track eligibility confirmed (records reconciled)

- **Builder confirmation, 6 Dec about 06:23:** Classic track eligibility is confirmed by ETHGlobal,
  as recorded on 4 Dec in [`docs/kickoff-gate.md`](kickoff-gate.md) (item 1: the builder asked
  ETHGlobal, disclosed the pre-kickoff work and was confirmed eligible).
- **Supersedes** the "Still open" line in "Prize selection, Uniswap Foundation only (#18)" above and
  the "eligibility confirmation" priority under "#16 approved; #34 designed and deferred; #19 not
  approved". Those entries are kept as written. `AI-USE.md` "Disclosure status" is ticked.

## 6 December 2026: documentation audit (#16.7); hosting and deployment status clarified

- **Hosting (builder, 5 Dec, restated):** the public interface will be hosted on the builder's VPS, planned
  at `bursarprotocol.xyz` (nameservers at Cloudflare; not live yet). `app/vercel.json` is kept
  unchanged: it is unused for this deployment and there is no demonstrated reason to remove it.
  Static-host notes: `docs/specs/11-interface.md`.
- **#9 status:** the launcher is on the unmerged branch `task/9-deploy`; nothing has been broadcast.
  The builder plans to run plan, rehearsal and broadcast from their own machine on 6 Dec (about
  09:00). This entry authorizes no public transaction.
- **Records reconciled without erasing history:** `docs/kickoff-gate.md` (current-status note above
  its first write-up), `AI-USE.md` (disclosure wording; times recovered from commits or marked
  uncertain), `CLAUDE.md` (factual corrections only). Spec: [`docs/specs/16-docs-audit.md`](specs/16-docs-audit.md).

## 6 December 2026: #9 review of `175dc04`; integration and actual-address rehearsal approved

- **Decision (builder, independent review pasted into the Claude Code session, about 10:45
  Netherlands time):** `task/9-deploy` approved for integration with `main` and for the
  actual-address rehearsal only. The previously approved safeguards stay. No new features, preset
  changes or unrelated refactoring. **No public transaction is authorized:** a broadcast needs the
  builder's separate explicit approval of the final manifest hash.
- **Required:** F1 merge `main` without rebasing; F2 final manifest and full rehearsal with the
  builder's actual public owner and agent addresses (hash, predicted addresses, dependency checks,
  block provenance, results, costs); F3 validate the mktx, hash, publish signing sequence with a
  disposable local keystore on an isolated anvil, no production key in the cloud; F4 independent
  Safe `ExecutionSuccess` and no `ExecutionFailure` checks for transactions 3 to 9 in the public
  deployment verification.
- **After a successful deployment and independent read-back:** populate `PUBLIC_REGISTRY` with
  the confirmed identities and creation block, and verify the public inspector result without
  mixing in recorded fork execution evidence. If any transaction was already submitted, report its
  hash and the deployment state first; no automatic retry or recovery.
- **Status:** F1 to F4 done on the branch (see `docs/specs/09-deploy-base.md`); F2 done in
  `1ec2ec7` with the builder's addresses. Accepted in the review of PR #68 below.

## 6 December 2026: PR #68 (#9 deployment tooling) approved; implementation and rehearsal accepted

- **Decision (builder, independent review of PR #68 at `1ec2ec7`, about 11:11 Netherlands time):**
  CI green; approved for merge. F1 to F4 accepted. The actual-address rehearsal and the
  disposable-keystore signing rehearsal accepted. No further deployment implementation changes
  are required. #9.0, #9.1 and #9.2 are complete.
- **Reviewed manifest:** `0x4e588621b92a6ca2fd547e68d3b245e0cfc5cf6fa9c70109ee46702dff5fb010`,
  source commit `e0705eb`. Do not regenerate it unnecessarily.
- **Funding:** the recorded owner balance (0.0099 ETH) is not sufficient against the rehearsal's
  requirement of about 0.030455366 ETH. The builder resolves funding locally and confirms both
  wallet identities.
- **Broadcast (#9.3):** still not authorized. It needs the builder's separate explicit
  authorization of the exact reviewed manifest hash and successful fresh mainnet pre-checks.
- **After a broadcast:** keep all eleven transaction hashes and receipts; verify the deployment
  independently through the second RPC provider; record the actual deployment block, block hash
  and addresses; populate `PUBLIC_REGISTRY`; verify the live inspector configuration; update
  README, `FEEDBACK.md` and the submission's deployment wording accurately. Do not mix recorded
  fork execution evidence with public-chain configuration evidence.
- **Not allowed:** a live swap, automatic recovery, a repeated owner call, unrelated refactoring or
  a new feature.

## 6 December 2026: broadcast of the #9 manifest approved

- **Decision (builder, in the Claude Code session, about 11:37 Netherlands time):** "Approved:
  broadcast manifest 0x4e588621b92a6ca2fd547e68d3b245e0cfc5cf6fa9c70109ee46702dff5fb010".
- **What it covers:** the eleven transactions of `deployments/base-mainnet.manifest.json`
  (code commit `e0705eb`; owner `0x9a464B25A4E90803cAFf7182984587B9a0Cea726`, agent
  `0x4ffd9c5a5397fcC4E6eD7Fd1d1B01B3fd21227D4`; predicted Safe
  `0xB6591f7bE87E41336793377d466f93D58f118db6`, predicted Roles
  `0x13068210Fd608720C0134B4Ff25880Ed75456343`), sent once by the builder on the builder's machine
  with `script/deploy-base.sh --broadcast`, signed with an encrypted local keystore. Nothing else:
  a changed parameter means a new plan, a new hash and a new approval.
- **State at approval:** owner balance 0.0460142 ETH on Base (required 0.030455 ETH), owner nonce 0
  (nothing submitted), base fee 0.005 gwei against the manifest's 0.1 gwei cap; `main` at `6cb4587`
  with `src/`, `script/`, `lib/` and `foundry.toml` identical to `e0705eb`; CI green on `6cb4587`.
- **Unchanged:** no automatic retry or recovery; on a stop, report the partial record and the
  hashes first. No live swap on Base mainnet.

## 6 December 2026: project submitted to ETHGlobal (#22)

- **Recorded (builder, in the Claude Code session, about 12:25 Netherlands time):** "video is
  uploaded and project is submitted https://ethglobal.com/showcase/bursar-cidd4". Submitted before
  the internal target (16:00) and the official deadline (18:00).
- The showcase page was not fetched from the session (Cloudflare challenge); the URL is the
  builder's. The submitted field values are the builder's; `docs/submission/ethglobal-form.md` is
  the draft, not a copy of the submitted form.
- **Still open:** the hosted interface at bursarprotocol.xyz (#11, #66; rebuild from `main` and
  the CSP of spec 11 with the #9.7 endpoints) and the Uniswap developer feedback form (#18.6, with
  its baseline record on issue #18). Judging continues after the deadline; any change to `main`
  after submission is compared with what was submitted.
