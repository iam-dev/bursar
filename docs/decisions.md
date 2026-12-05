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
