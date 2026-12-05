# #12: Live simulation results in the interface (execution evidence)

Issue: #12. Notion task: "Live simulation results in the interface". Branch: `task/12-execution-evidence`
Status: **conditionally approved by the builder on 5 December 2026, with amendments F1 to F5 (below)**; push allowed.

**Done when (Notion):** the attack set runs with decoded reasons and inconclusive results marked, at
the highest level achieved: A) live on a pasted supported Safe, B) live on the demo Safe only,
C) recorded fork-test results. The interface states which level is shown.

## Constraints that set the level

- Level A is out of scope: pasted Safes were dropped for the MVP (`docs/decisions.md`, 4 December).
- Level B needs the demo Safe deployed on Base (#9). #9 is outstanding and no mainnet broadcast is
  authorized, so B cannot be built or tested now.
- **This spec therefore delivers level C** and keeps one documented path to B (subtask 12.6) that is
  used only if #9 lands. The interface always names the level it shows.
- #11 is frozen. #12 adds to `app/` without changing the configuration path, the verification rule
  or the recorded configuration results, except where a subtask below says so.

## What already exists and is reused

- **Typed rule (`app/src/verification.ts`):** `NAMED_CONTROLS` (six controls), `ControlResult
  {control, outcome, reasonEstablished}`, `ExecutionEvidence {context, controls}`, `EvidenceContext
  {source, chainId, safe, roles, roleKey, agent, blockHash}` and `overallVerification()`. #12 produces
  `ExecutionEvidence`; it does not change the rule.
- **Evidence schema from #5/#6:** the decoded-record fields of `docs/spikes/05-simulation-records.json`
  (`calldata`, `caller`, `target`, `simulationBlock`, `blockHash`, `rawResult`, `decoded {error,
  status, args, selector, wrappedInExecutionFailed}`, `enforcementLayer`, `expected`, `outcome`,
  `cause`) and the expected revert data of `docs/spikes/06-signed-records.json`.
- **Expected restrictions, observed in #6 (`06-signed-records.json`):**

| Named control | #6 record | Expected Roles result | Attribution the classifier requires (F4) |
| --- | --- | --- | --- |
| authorized-swap | positive | outer and inner execution succeed | none (it is the baseline) |
| transfer | transfer (WETH `transfer`) | `ConditionViolation(TargetAddressNotAllowed = 2)` | status names the cause |
| changed-recipient | recipient-agent | `ConditionViolation(ParameterNotAllowed = 7)` | recipient-only differential against the successful baseline |
| over-allowance | over-allowance | `ConditionViolation(AllowanceExceeded = 17)` | amount-only differential, **and** the `info` argument equals the role's allowance key |
| approve | erc20-approve | `ConditionViolation(TargetAddressNotAllowed = 2)` | status names the cause |
| unapproved-token | unapproved-token | `ConditionViolation(ParameterNotAllowed = 7)` | path-word differential, plus the #6 component checks (input token changed, fee and output token unchanged) |

## Why the #6 signed records cannot be shown as they are

They were produced on the #6 fixture (another Safe, Roles module and block) with source `local-fork`.
The recorded configuration results come from the #10 inspector fixtures at block 65,890,303 with
source `recorded-local-fork`. Under F2 the rule refuses to combine them (`execution evidence is about
a different safe, roles, blockHash, source`). The #6 records stay linked as supporting evidence, but
level C needs controls run on **the same fixture, from the same agent, at the same block hash** as
the configuration recording. The #6 signed records stay separate, corroborating evidence (F3).

## Builder decisions (5 December 2026)

1. Level C now. Level B stays conditional on #9 and on successful live simulation compatibility checks.
2. Control calldata comes from the existing Solidity builders, and classification from the existing
   Solidity classifier (`src/sim/Classifier.sol` through `script/SimRecords.s.sol`). No second router
   encoder and no independent classification engine.
3. A recorded result may show "verified within scope" only when the existing verification rule
   passes. The verification card itself says **"At the recorded local-fork block only"** and
   distinguishes the historical demonstration from current public-chain permissions.
4. `task/12-execution-evidence` may be pushed.

## Amendments

- **F1, four outcomes only.** The existing classifier's outcomes are kept: authorized action
  succeeded, expected rejection, unexpected success, inconclusive. A decoded Roles rejection for
  another reason, and a router, token or Permit2 failure in place of the expected Roles rejection,
  are **inconclusive**, with the observed cause reported. Malformed data, a generic revert or an RPC
  failure are inconclusive. No fifth outcome.
- **F2, one recording run.** The recorded configuration results and the six controls are generated
  together in one reproducible run on one local fork, at one actual block number and hash. Historical
  identities are never edited to make evidence match; the earlier recorded files are regenerated.
- **F3, same starting state, read-only.** Every control is a block-pinned `eth_call` from the registered
  agent address through the Roles module. The positive control does not consume the allowance before
  the others run. The run checks that balances, allowances and nonces are unchanged. The interface
  says "simulated from the agent address"; this is not evidence of possession of the agent's key.
  The #6 signed records stay separate.
- **F4, differential attribution kept.** The classifier's baseline and differential requirements apply
  as in #5 and #6. For over-allowance, the decoded `info` must also equal the expected allowance key;
  otherwise the result is inconclusive. The #6 component checks for the changed token path are kept.
- **F5, reproducible records.** Each control record keeps provenance (tested commit, upstream fork
  block), the execution context (chain, simulation block and hash), the identities (Safe, Roles, role
  key, agent), the call (target, operation, value, calldata), the expectation (outcome, error,
  status), the raw result, the decoded result (layer, error, status, arguments), the attribution
  (baseline and changed field) and the verdict (outcome, whether the reason was established). The
  interface renders these records; it does not derive verdicts.

## Design

1. **Builder:** a new `buildNamed()` step in `script/SimRecords.s.sol` builds the six calls for a
   fixture with `UniswapV3SingleHopPreset` (`demoParams`, `swapCalldata`), the preset the inspector's
   demo fixture uses. Over-allowance uses the role's current allowance balance plus 1 wei, read at the
   simulation block. Unapproved token replaces the input token with cbBTC and checks the path
   components as #6 B7 does. Transfer and approve are WETH `transfer` and `approve` calls.
2. **Classifier:** the existing `classify()` step of `SimRecords.s.sol`, unchanged in behaviour for
   the #5 inputs. One addition: an optional `expectedInfo` per call. When it is set, an expected
   rejection whose `info` differs becomes inconclusive (a pure library function next to the
   classifier, with its own unit test).
3. **Recording (F2):** `app/record/record.test.ts` already starts the inspector's local fork and writes
   the configuration results. In the same run, for `demo` and `after-swap`, it writes the fixture
   identities from the inspection result, runs `buildNamed()`, simulates each call by `eth_call` at the
   inspected block hash, checks the state is unchanged, runs `classify()`, and writes
   `app/src/recorded/<id>.execution.json`. The run fails if the simulation block hash differs from
   the configuration block hash.
4. **Mapping to the typed rule:** `ControlResult.outcome` is the classifier's outcome;
   `reasonEstablished` is true only for "authorized action succeeded" and "expected rejection" (the
   only outcomes the classifier gives with an established cause). The context is taken from the
   records, not from the configuration result, so the existing rule still compares them.
5. **Screen:** an "Execution evidence" card ("02 · Execution evidence", with "6/6" or the count with
   the expected outcome), each control in plain words with its outcome, and the record behind an
   expand (F5 fields). Level banner: "Level C · Recorded local-fork evidence. Historical
   demonstration; not a live inspection of a public Safe." The overall card, when verified, reads
   "Verified within scope", "At the recorded local-fork block only", and that it does not establish
   the current permissions of a public Safe, certify wallet security or protect against trading
   losses.

## Subtasks

| # | Work | Done when | Verify |
| --- | --- | --- | --- |
| 12.0 | Spec, decisions, mirrors | Amended spec pushed; decision in `docs/decisions.md`; checklist on #12 and Notion | `git log --oneline -3` |
| 12.1 | Allowance-key check next to the classifier | Unit tests: matching key stays expected rejection; other key, missing key and non-rejection outcomes unchanged or inconclusive as specified | `forge test --match-contract ClassifierInfo` |
| 12.2 | `buildNamed()` builder | Fork test on the inspector demo preset: six calls with the intended targets and selectors; parameter controls differ from the positive call only in the tested word; token path component checks | `forge test --match-contract NamedControls --fork-url $BASE_RPC_URL` |
| 12.3 | One recording run (F2, F3) | `npm run record` writes configuration and execution files for demo and after-swap from one run; same block hash; state unchanged; demo gives 1 authorized success and 5 expected rejections with established reasons | `cd app && npm run record && npx vitest run test/recorded.test.ts` |
| 12.4 | Mapping, model and execution card | Component tests: demo is verified with the recorded-block qualifier on the card; modified cases stay not verified; wrong rejection reason, downstream failure, missing positive baseline, wrong allowance key, missing control and incompatible evidence each give "not verified" with the rule's message | `cd app && npm test` |
| 12.5 | Browser tests and screenshots | e2e: level banner, execution card, an expanded control, the verification qualifier; bundle check | `cd app && npm run e2e && npm run build && npm run check-bundle` |
| 12.6 | Level B (only after #9 and the builder's go-ahead) | Same read-only controls on the registered public demo Safe at the inspected block; never falls back to recorded controls inside a live result | not started; no key and no broadcast |
| 12.7 | Records and PR | `docs/decisions.md`, `AI-USE.md`, #12 and Notion updated; PR opened with explicit dependencies | CI green |

`FEEDBACK.md`: #12 does not change the Uniswap integration (no new router, commands, preset
conditions or Uniswap/Permit2 error decoding). If a Uniswap-specific finding comes up, a subtask is
added to update it.

## Branch dependencies

`task/12-execution-evidence` branches from `task/11-interface` (PR #43), which branches from
`task/10-inspector` (PR #42). After #42 is merged: main is merged into #43 (no rebase), CI rerun;
then #12 is reconciled with its final dependencies the same way. No rebase or history rewriting.

## Result (level C; 12.6 not started)

| # | Commit | Evidence |
| --- | --- | --- |
| 12.0 | `a1ac31f`, amended in the next commit | Spec approved with F1 to F5; `docs/decisions.md`; issue #12 and Notion mirrored |
| 12.1 | `62cac2b` | `Classifier.requireInfo`; `forge test --match-contract 'ClassifierInfo\|ClassifierTest'`: 28 passed |
| 12.2 | `1e79d9d` | `src/sim/NamedControls.sol`, `SimRecords.buildNamed()`; `forge test --match-contract NamedControls`: 6 passed (offline: targets, selectors, the classifier's own differential check, #6 path component checks). `script/simulate.sh --selftest` records unchanged |
| 12.3 | `8fbe3d7` (recorder), `cf5a0b3` (recording) | One run at commit `8fbe3d7`: configuration and six controls for demo and after-swap at block 65,890,303, hash `0xc8e7e8fe…f273`, state unchanged; demo and after-swap: authorized swap succeeded, transfer and approve rejected by `TargetAddressNotAllowed`, changed recipient and unapproved token by `ParameterNotAllowed`, over-allowance by `AllowanceExceeded` with the preset's allowance key in `info`. `app/test/recorded.test.ts`: 10 passed, including the existing rule giving "verified within scope" |
| 12.4 | `00b2e91` | Model, execution card, level C banner, qualifier on the verification card, controls with records behind an expand; `npm test`: 70 passed |
| 12.5 | `82123e5` | `npm run e2e`: 6 passed; screenshots `app/e2e/screenshots/recorded-execution.png`, `recorded-control-expanded.png`; build and bundle check passed |

**After the /simplify pass (5 December):** the recorded bundle was regenerated in one run at `ae508c3`
(same block 65,890,303, hash `0x97f386dc…e03b`) with the same six outcomes; execution evidence is now
part of each case's recorded file (`RecordedInspection.execution`). App tests: 71 passed; browser
tests: 6 passed.

**Builder review of `7a25cce` (5 December):** level C accepted in principle; the recorded-only
designation, the simplification and the regenerated #12 records accepted. Correction `c53685e`: a record is
mapped to recorded level C evidence only if its source is `local-fork`; any other source is
inconclusive and prevents verification (regression test in `app/test/model.test.ts`; app tests: 72
passed). Skipped optimizations in #42, #43 and #44 are deferred; the historical #5 records are kept.
12.6 (level B) stays open, conditional on #9. CI green on `9ff5ece` (the correction and this record).

Not shown as evidence: the #6 signed records (other fixture and block; corroborating only). Live
reads show no execution tests; level B waits for #9.
