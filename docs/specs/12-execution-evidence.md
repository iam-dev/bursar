# #12: Live simulation results in the interface (execution evidence)

Issue: #12. Notion task: "Live simulation results in the interface". Branch: `task/12-execution-evidence`
(local only until the builder allows a push). Status: **draft, awaiting the builder's approval.**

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

| Named control | #6 record | Expected Roles result |
| --- | --- | --- |
| authorized-swap | positive | success |
| transfer | transfer (WETH `transfer`) | `ConditionViolation(TargetAddressNotAllowed = 2)` |
| changed-recipient | recipient-agent | `ConditionViolation(ParameterNotAllowed = 7)` |
| over-allowance | over-allowance | `ConditionViolation(AllowanceExceeded = 17, info = the role's allowance key)` |
| approve | erc20-approve | `ConditionViolation(TargetAddressNotAllowed = 2)` |
| unapproved-token | unapproved-token | `ConditionViolation(ParameterNotAllowed = 7)` |

## Why the #6 signed records cannot be shown as they are

They were produced on the #6 fixture (another Safe, Roles module and block) with source `local-fork`.
The recorded configuration results come from the #10 inspector fixtures at block 65,890,303 with
source `recorded-local-fork`. Under F2 the rule refuses to combine them (`execution evidence is about
a different safe, roles, blockHash, source`). The #6 records stay linked as supporting evidence, but
level C needs controls run on **the same fixture, from the same agent, at the same block hash** as
the configuration recording.

## Design

1. **Calldata comes from the existing Solidity helpers.** A new forge script
   `script/ControlCalldata.s.sol` builds the six control calls for the demo fixture with the helpers
   the #6 tests use (`U.swapCalldata` and the preset parameters), and writes them as JSON. No
   Universal Router encoding is re-implemented in TypeScript.
2. **Simulation:** `eth_call` of `execTransactionWithRole(to, value, data, operation = Call, roleKey,
   shouldRevert = true)` on the Roles module, `from` the agent, at the block hash the inspector read.
   This is a simulation from the agent address, not a signed transaction; the interface says so.
3. **Classifier (TypeScript, pure):** decodes the revert data with viem against the Roles errors
   (`NoMembership`, `ConditionViolation(uint8,bytes32)`, `ModuleTransactionFailed`) and compares it with
   the table above:
   - success where success is expected: "authorized action succeeded", reason established;
   - success where a rejection is expected: "unexpected success";
   - the expected Roles error, status and (for over-allowance) info: "expected rejection", reason
     established;
   - a decoded Roles error with another status or info: "expected rejection", reason **not**
     established (rejected, but not by the restriction this control tests);
   - anything else (empty data, `Error(string)`, an unknown selector, an RPC error): "inconclusive".
   This mirrors `src/sim/Classifier.sol` (#5); the unit tests use the revert data of the #6 records.
4. **Recording (level C):** the existing recorder (`app/record/record.test.ts`) also writes, for the
   `demo` and `after-swap` cases, `app/src/recorded/<id>.execution.json`: one record per control
   with the #5 fields above plus `outcome` and `reasonEstablished`, and a context identical to the
   configuration context of that case. The modified and unregistered cases get no execution file,
   so they show "no execution-test evidence".
5. **Screen:** an "Execution tests" card under the configuration card. Plain words first ("The agent
   tried 6 actions: 1 allowed as expected, 5 rejected by the expected restriction"), each control
   behind an expand with target, calldata selector, block, decoded error, status name and raw data.
   Inconclusive and unexpected results use the warning and error colours; no assurance wording.
   A level banner on every result: **"Level C: recorded fork-test results. Not live, not the
   current permissions of any public Safe."** The overall card then follows the existing rule.

## Subtasks

| # | Work | Done when | Verify |
| --- | --- | --- | --- |
| 12.0 | Spec and branch | Spec approved by the builder; branch allowed for push; checklist mirrored to #12 and Notion | builder's approval recorded in `docs/decisions.md` |
| 12.1 | Classifier `app/src/controls.ts` (expected table, decode, outcome) | Unit tests pass for each table row using the #6 revert data, plus: wrong status, wrong allowance key, empty data, `Error(string)`, unknown selector, RPC error, unexpected success | `cd app && npx vitest run test/controls.test.ts` |
| 12.2 | `script/ControlCalldata.s.sol` | Emits the six calls for the demo fixture; a forge test checks each decodes to the intended target and selector and that the parameter controls (changed recipient, over-allowance, unapproved token) differ from the positive call only in the tested field | `forge test --match-contract ControlCalldata --fork-url $BASE_RPC_URL` |
| 12.3 | Recorder writes `demo` and `after-swap` execution files | Files written from a real run; their context equals the configuration context exactly; demo gives 1 success and 5 expected rejections with established reasons | `cd app && npm run record` then `npx vitest run test/recorded.test.ts` |
| 12.4 | Model and "Execution tests" card with level banner | Component tests: demo shows "verified within scope" with level C named; above-budget and periodic stay "not verified"; a record with a changed block hash, a missing control, a duplicate or an inconclusive control gives "not verified" with the rule's message | `cd app && npm test` |
| 12.5 | Browser tests and screenshots | e2e covers the demo with execution tests, an expanded control and the level banner; bundle check passes | `cd app && npm run e2e && npm run build && npm run check-bundle` |
| 12.6 | Level B path (only if #9 is deployed and the builder allows it) | The live runner runs the same calls by `eth_call` on public Base at the inspected block; the banner says "Level B: live simulation on the demo Safe"; failures fall back to "inconclusive", never to level C results | not started unless #9 is done; no transaction is broadcast |
| 12.7 | Records, mirrors and PR | `docs/decisions.md`, `AI-USE.md`, issue #12 and Notion updated; PR opened against the branch #11 merges into | CI green on the PR |

`FEEDBACK.md`: #12 does not change the Uniswap integration (no new router, commands, preset
conditions or Uniswap/Permit2 error decoding). If a Uniswap-specific finding comes up, a subtask is
added to update it.

## Questions for the builder

1. Approve level C now, with B only after #9 (subtask 12.6)?
2. Approve generating the calldata in Solidity (12.2) rather than encoding Universal Router calls
   in TypeScript?
3. Should a recorded local-fork result be allowed to reach "verified within scope" on screen (the
   rule allows it with source `recorded-local-fork`, under the level C banner), or should level C
   always stop at a separate wording such as "verified within scope on a recorded local fork"?
4. Allow pushing `task/12-execution-evidence`?
