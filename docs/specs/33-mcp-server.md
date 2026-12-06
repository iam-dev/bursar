# #33 MCP server, with the #14 agent demonstration

Issues: [#33](https://github.com/iam-dev/bursar/issues/33) (MCP server, P0) and
[#14](https://github.com/iam-dev/bursar/issues/14) (minimal agent loop, P0) · Branch:
`task/33-mcp-server` · Timebox: about four hours for both together (builder, 5 Dec).

Status: **approved with amendments F1 to F6** (builder review, 5 Dec, about 20:05; "no further
approval round is necessary within these amendments"). Builder decisions: a deterministic,
goal-driven agent (no LLM, no new credential or model dependency); the arbitrary-action rejection
semantics as below, without field attribution; `task/33-mcp-server` may be pushed. Feature freeze
after #33 and #14.

Amendments (placed in the sections below): F1 recorded matching includes the block, hash and
source, with a canonical action hash; F2 `classifyAction()` reuses the classifier's decoding and
layer checks, only established Roles authorization errors are `rejected`, named controls unchanged;
F3 the three inspection results stay separate and one action result never verifies a role; F4 the
executed transaction is the exact simulated action at the same block, checked by balances and
allowance; F5 the existing local-fork checks, no RPC from tool arguments, no public signing; F6 the
agent branches on its goal, balances and Bursar's answers, with focused tests.

## Goal

Let an agent consult Bursar before it acts. A local MCP server (official SDK, stdio) exposes exactly
two tools, `bursar_inspect` and `bursar_test_action`, wrapping the existing inspector, the Solidity
classifier and the overall verification rule. A minimal agent connects to it as a real MCP client,
asks before acting, receives a decoded rejection for an overstepping action, revises its plan,
executes one legitimate swap on the local fork, and makes one no-trade decision.

**Enforcement stays with Zodiac Roles.** Calling Bursar is an opt-in pre-flight check by the agent.
Every tool response says so. Bursar's answers are evidence about one role at one block, never a
transaction authorization: Roles decides when the transaction is executed.

## Evidence modes (every response carries exactly one)

| Mode | When | What it means |
| --- | --- | --- |
| `live-fork` | `BURSAR_MCP_FORK_RPC` is a loopback URL to an anvil forked at the pinned Base block (checked with `anvil_nodeInfo`, as the inspector test launcher does), and the Safe is one of the registered demonstrations deployed on it | Read and simulated now, on the local fork, at a stated block and block hash. Not public Base |
| `recorded` | No fork is configured, the Safe matches exactly one registered committed recording (`app/src/recorded/*.json`), and for `bursar_test_action` the action and the full evidence context, block included, match one recorded control exactly (below, F1) | Historical: what was recorded on a local fork at block N, commit C. **Never** current authorization; the response says "historical recorded evidence; not an authorization of this transaction" |
| `unsupported` | Everything else: no fork and no exact recording, a configured fork that fails the local-fork checks (F5), public Base (needs #9), an unregistered Safe, an agent other than the registered one, `delegatecall`, a non-zero value, malformed input | No result is given. Never silently downgraded to another mode: a configured but failing fork is `unsupported`, not `recorded` |

`unknown` and `inconclusive` are results inside `live-fork` or `recorded`, not modes; they are
returned as they are, never hidden or rounded up.

## Tool 1: `bursar_inspect`

Input: `{ safe: address }`.

Output (JSON text content), always all three results separately (CLAUDE.md "three separate results"):

- `mode`, `network: "local-fork"`, `block: { number, hash }`, `inspectedRole: { roles, roleKey, agent }`.
- `configuration`: the inspector's `result` (`matches preset` / `permission mismatch` / `unknown`),
  reasons and warnings, unchanged.
- `executionEvidence`: the six named controls with their outcomes and causes. In `live-fork` mode
  they are simulated at the same block by the existing `simulateControls` path; in `recorded` mode
  they are the recorded ones.
- `overall`: `overallVerification(configurationEvidence(...), executionEvidence)`, the existing rule,
  with its `missing` list. Verified only within scope. (F3) The six controls must be about the same
  context and block as the configuration read; if they are missing, incomplete or incompatible the
  result is "not verified". Recorded controls are never combined with a live read, and no
  `bursar_test_action` result ever counts towards this.
- `authorizedInput` in plain words only when the configuration matches the preset (for example
  "0.05 WETH of WETH→USDC on the Uniswap Universal Router, output to the Safe"); otherwise
  "not established".
- `scope`: "this role only; not wallet-wide; enforcement is Zodiac Roles".

## Tool 2: `bursar_test_action`

Input: `{ safe, action: { to, value, data, operation }, agent?, at? }` (operation `0` call; `1`
delegatecall, and any non-zero value, are unsupported). The agent and role are the registered
demonstration's; an optional `agent` must equal it or the result is `unsupported`. `at: { blockNumber,
blockHash }` names the evidence block; it is required in `recorded` mode (F1) and, when given in
`live-fork` mode, must be the fork's current block. The server never takes an RPC URL from a tool
argument (F5).

Every result carries `actionHash = keccak256(abi.encode(address to, uint256 value, uint8 operation,
bytes data))` (canonical ABI encoding, F1) and the evidence context it is about (chain, Safe, Roles,
role key, agent, block number and hash, source).

### `live-fork` mode

1. Read-only `eth_call` from the agent to Roles, `execTransactionWithRoleReturnData(to, value, data,
   operation, roleKey, false)`, pinned to the current block hash; state read before and after must
   be equal (the existing `state()` check).
2. Classified by the **existing Solidity classifier** (`Classifier.classify`) through a new
   `SimRecords.classifyAction()` entry that reads one call and one response, with the expectation
   `AuthorizedSuccess` (the agent intends the action to execute), no baseline and `Field.None`. No
   new decision logic in TypeScript or Solidity; the response reports the classifier's own
   `outcome`, `layer`, `cause` and `decoded`. (F2) `classifyAction()` is a new script entry only:
   `Classifier.sol`, `KnownErrors.sol`, `classify()` and the named controls are not changed, so the
   six named-control outcomes and their differential requirements stay as they are (the existing
   Foundry suite must still pass unchanged).
3. Mapped to the issue's four answers, by the classifier's fields only:

| Classifier verdict | `bursar_test_action` result |
| --- | --- |
| `AuthorizedSuccess` (layer none) | `authorized-in-simulation`: Roles allowed it and it executed in a read-only simulation at block N. Not a guarantee that it executes later |
| `Inconclusive`, layer `Roles`, decoded Roles error | `rejected`: the decoded Roles error, e.g. `ConditionViolation(AllowanceExceeded)` or `NoMembership`. Which field caused it is not attributed for an arbitrary action (attribution is only established for the named controls); a `ParameterNotAllowed` does not say which parameter |
| anything else (downstream failure, unknown revert, infrastructure) | `inconclusive`, with the classifier's cause |

(F2) `rejected` needs all of: an outer revert of the Roles call (not inner data), a selector that is
one of Roles' own authorization errors (`KnownErrors.isRolesError`), arguments of exactly the
signature's length, a `ConditionViolation` status inside the known range, and therefore layer
`Roles` set by the classifier. Each of these is the classifier's existing check; a known error that
fails one of them stays `inconclusive`. Generic (`Error(string)`, `Panic`), unknown, malformed and
downstream failures, RPC errors and a changed state are `inconclusive`. An `inconclusive` or
`unsupported` result is not "allowed".

### `recorded` mode

Exact match on all of (F1):

| Action identity | Evidence identity |
| --- | --- |
| target, value, operation, calldata, as `actionHash` (canonical ABI encoding) | chain ID, Safe, Roles module, role key, agent, block number and block hash (`at`), source (`local-fork` record in a `recorded-local-fork` recording) |

The response returns that record's classifier outcome, decoded reason, block, block hash and
commit, labelled `recorded` and "historical recorded evidence; not an authorization of this
transaction". Any other action, even one byte different (for example a later deadline), or another
block, is `unsupported`. A recorded success is never an authorization for a newly built
transaction, even with identical calldata: the result is about that block only.

## Agent demonstration (#14)

`mcp/agent/` (TypeScript), connected through the SDK's stdio client transport to the server process
(the one actual MCP client connection). It runs against a fresh local fork with the fixtures
deployed (the existing launcher), in `live-fork` mode, and writes a transcript of every tool call and
decision to a JSON file kept as evidence.

1. **Goal:** swap 0.08 WETH from the Safe to USDC, then hold until a target USDC balance is reached.
2. Ask `bursar_inspect`: matches preset, verified within scope, authorized input 0.05 WETH.
3. Plan A: swap 0.08 WETH. Ask `bursar_test_action`: `rejected`, `ConditionViolation(AllowanceExceeded)`.
4. **Revise** to 0.01 WETH (within the remaining allowance). Ask again: `authorized-in-simulation`.
5. **Decide** to trade (rule below) and **execute** the swap from the agent address on the local
   fork through Roles (the fixture agent, a code-free development address, is impersonated on the
   confirmed loopback anvil only; no key). Roles enforces. (F4) The transaction sent is
   `execTransactionWithRole(to, value, data, operation, roleKey, true)` with exactly the action whose
   `actionHash` was answered `authorized-in-simulation`; if the fork's block is no longer the one
   simulated, the agent asks again before sending. After mining it checks: receipt status, the
   Roles call's successful inner execution (shouldRevert true, and the router's effect below), the
   Safe's WETH down by the input, the Safe's USDC up, and the role's allowance down by the input.
   Receipt success alone is not enough; any failed check is reported as a failed execution.
6. **No-trade decision:** the agent reads the Safe's USDC balance again; the target is reached, so it
   decides not to trade, and sends no transaction.

The MCP server is read-only: it has no tool that sends, signs or broadcasts. Only the separate agent
process sends, and only the one local-fork transaction above (F4, F5).

**Decision rule (F6), deterministic and goal-driven.** Each tick the agent reads its goal (target
USDC in the Safe) and the Safe's balances, then:

| State or Bursar answer | Agent behaviour |
| --- | --- |
| target already reached | no trade; no transaction |
| `bursar_inspect` not "verified within scope" | no trade |
| proposed action `rejected` | revise the plan (smaller input, within the authorized input Bursar reported) and ask again; at most one revision |
| `authorized-in-simulation` at the current block | may execute exactly that action |
| `inconclusive` or `unsupported` | does not execute |
| execution fails, or a post-execution check fails | reports failure; never claims success |

Each row has a focused unit test against a stubbed tool client, separate from the end-to-end run.

## Decisions

- D1. Package `mcp/` (TypeScript, Node, `@modelcontextprotocol/sdk` 1.32.x, `zod`, `viem`), importing
  the inspector (`inspector/src`), the verification rule and record mapping (`app/src`), and the
  simulation path (`app/record/execution.ts`) by relative path, as `app/record` already does. No
  copy of their logic.
- D2. **Agent decision-maker (builder to confirm).** Recommended: a deterministic rule-based agent
  (goal, Bursar's answers, its own balance) so the demonstration is reproducible for the video and
  needs no new credential or host. Alternative: an LLM call (Anthropic API) chooses the plan from
  Bursar's answers; adds an API key, network host and non-determinism. CLAUDE.md marks the LLM as a
  guess to confirm.
- D3. (F5) `live-fork` only through the existing local-fork checks: `BURSAR_MCP_FORK_RPC` must be
  `http://127.0.0.1:<port>` (the regex of the inspector's launcher), `anvil_nodeInfo` must report a
  fork at the pinned block, the chain ID must be Base's, and the Safe must be a registered fixture
  deployed on that fork. Chain ID alone is never taken as a local fork. The URL is read once from the
  environment at start; no tool argument can supply one. The agent's one transaction uses the same
  checks plus `anvil_impersonateAccount` of the registered development agent address. Public Base
  reads are `unsupported` until #9 and the builder's go-ahead; nothing here signs or broadcasts on a
  public chain.
  *Status (6 Dec):* #9 is deployed; the builder has not given that go-ahead, so public Base reads
  through the MCP tools stay `unsupported`. The live public read is the interface's and the CLI's.
- D4. Exactly two tools. Their descriptions: "Call before the agent signs any transaction from the
  Safe. Opt-in pre-flight evidence; Zodiac Roles enforces."
- D5. No hosted MCP, no HTTP transport, no npm publication here (that is #34, first to cut).
- D6. Cut rule (builder): if time runs out, keep the MCP server and a scripted client as a partial
  milestone; #14's autonomous-agent criteria are then not claimed.

## Acceptance

### #33 (MCP server)

- M1. An MCP client connects over stdio, lists exactly two tools (`bursar_inspect`,
  `bursar_test_action`) and calls both. Test through the SDK client.
- M2. `bursar_inspect` returns the three results separately with role, block number and hash, and the
  mode. On the demo fixture: matches preset, 6/6 controls, verified within scope (`live-fork`). On the
  periodic-refill fixture: `unknown`, not hidden. On the drift or above-budget fixture: permission
  mismatch, not verified.
- M3. `bursar_test_action` (`live-fork`) returns `authorized-in-simulation` for the authorized swap,
  `rejected` with the decoded Roles error for an over-allowance swap and for a changed recipient
  (no field named), and `inconclusive` for a downstream failure; state unchanged by the simulation;
  the existing Foundry suite passes unchanged (F2).
- M4. `recorded`: an action byte-identical to a recorded control, with the same Safe, Roles, role,
  agent, block number and hash, returns that record labelled historical; changing one byte, the
  block hash or the Safe returns `unsupported`; without `at` it is `unsupported` (F1).
- M5. `unsupported` for: an unregistered Safe without a fork, a configured fork URL that is not
  loopback or not anvil at the pinned block (never falls back to `recorded`), `delegatecall`, a
  non-zero value, a mismatched agent, malformed input. Every response has a `mode` (F5).
- M7. (F3) `bursar_inspect` keeps the three results separate; a live read whose six-control
  evidence is missing or about another block is "not verified"; a live result never uses recorded
  controls.
- M6. No response calls a result an authorization of the transaction; wording rules (no "safe" as a
  claim, "secure", "guaranteed") checked by a test.

### #14 (agent)

- G1. The agent connects to the server as an MCP client over stdio and consults Bursar before acting.
- G2. It receives `rejected` with a decoded reason for the overstepping plan and revises the plan.
- G3. It executes one legitimate swap on the local fork through Roles, the exact action Bursar
  answered `authorized-in-simulation` at that block (F4); receipt, Safe WETH and USDC balances and
  the role's allowance consumption show it.
- G4. It makes one no-trade decision and sends no transaction for it.
- G5. The transcript (tool calls, answers, decisions, transaction hash, blocks) is committed as
  evidence, labelled local fork.
- G6. (F6) Unit tests of the decision rule: rejection leads to a revised plan; authorized in
  simulation may execute; inconclusive and unsupported do not execute; target reached means no
  trade; a failed execution is not reported as success.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 33.0 | Spec approved; checklists mirrored to #33, #14 and Notion | builder approves | read issues and Notion |
| 33.1 | `mcp/` package, stdio server, two tools listed | M1 test passes | `cd mcp && npm test` |
| 33.2 | `bursar_inspect` (live-fork, recorded, unsupported) | M2 tests pass | `cd mcp && npm test` |
| 33.3 | `SimRecords.classifyAction()` and `bursar_test_action` live-fork | M3 tests pass | `cd mcp && npm test`; `forge build` |
| 33.4 | Recorded exact match and unsupported paths | M4, M5, M6, M7 tests pass | `cd mcp && npm test` |
| 14.1 | Agent decision rule and its unit tests; agent over the MCP client: inspect, rejected, revise, swap, no-trade | G6 tests pass; G1 to G4 in one run | `cd mcp && npm test`; `npm run agent` |
| 14.2 | Transcript committed; second run without manual fixes | G5; two runs pass | `npm run agent` twice |
| 33.5 | Result, AI-USE.md, CI, pull request | CI green | GitHub checks |
| 33.6 | PR #49 review F1: only Roles authorization errors with valid arguments are `rejected` | focused tests pass; classifier unchanged | `cd mcp && npm test`; `forge test` |
| 14.3 | PR #49 review F2: the agent checks action hash, role context, source, chain and block before sending; block rechecked in `execute()`; Roles module in the registration check | focused tests pass; one corrected run recorded | `cd mcp && npm test`; `npm run agent` |

`FEEDBACK.md`: no change expected (no change to the Uniswap integration). If the agent's swap or the
decoding surfaces a Uniswap-specific finding, a short entry is proposed to the builder instead.

## Out of scope

Hosted MCP, HTTP transport, npm publication (#34), more tools, trading strategies beyond the one
rule, public Base reads or transactions, changes to the inspector, classifier or verification rule.

## Result

Implemented on `task/33-mcp-server` (commits `3445a98` 33.1, `5478457` 33.2, `266c6fe` 33.3,
`f0eabcf` 33.4, `bfc4687` 14.1, `f2a9744` 14.2). Everything below is local-fork evidence; nothing
was sent to public Base.

**Tests:**
- `cd mcp && npx vitest run`: 49/49, from `56ae91f` plus the test-config fix in the next commit, on a
  fresh local anvil fork at the pinned block 65,890,000. (An earlier run from `f2a9744` was 50/50
  because the default suite also matched the agent run. That run overwrote the transcript, and the
  overwritten file was committed in `56ae91f`. The next commit restores the `bfc4687` transcript and
  keeps the agent run in `npm run agent` only.)
  This covers the stdio client and the two tools (M1); recorded, unsupported and wording (M4 to
  M6); the three-results separation (M7); the verdict mapping and action hash; the decision rule
  (G6); live `bursar_inspect` (M2); and live `bursar_test_action` (M3).
- `forge test`: 231/231. `src/` and `test/` are unchanged, and so are the classifier and the named
  controls (F2).
- `npm run agent`: passed twice from `bfc4687`, each on its own fresh fork. The normalized decisions,
  tool answers and execution checks of the two runs are identical; hashes are excluded.

**Agent run (G1 to G5):** [`mcp/evidence/agent-transcript.json`](../../mcp/evidence/agent-transcript.json).
1. `bursar_inspect`: live-fork, verified within scope, at block 65,890,314.
2. 0.08 WETH: `rejected`, `ConditionViolation(AllowanceExceeded)`.
3. Revised to 0.01 WETH: `authorized-in-simulation` at the same block.
4. Executed that exact action (transaction `0x787ee579…` in local-fork block 65,890,315). Every check
   held:
   - receipt status success, sent from the agent to Roles;
   - Safe WETH 0.05 → 0.04;
   - Safe USDC 0 → 15.485792;
   - role allowance 0.05 → 0.04.
5. Next tick: target reached (start + 10 USDC), so no trade and no transaction.

**Deviations from the text above, for the builder's review:**
- `classifyAction()` was not needed. `SimRecords.buildAction()` writes the proposed action as one
  call expecting `AuthorizedSuccess` (no baseline, `Field.None`). The unchanged `classify()` judges
  it, through the unchanged `simulateControls` path (block check, `eth_call` pinned to the block
  hash, state check). This means less new code than planned.
- `SimRecords.buildSwap()` builds the agent's swap with the preset's own `U.swapCalldata`. It takes an
  optional minimum output, which only the downstream-failure test uses (an unreachable minimum
  gives `V3TooLittleReceived` after Roles allowed the call).
- Recorded `bursar_test_action` reports a recorded named control under its own historical
  expectation: an expected rejection with layer roles is `rejected`, the authorized swap is
  `authorized-in-simulation`, and both are labelled historical.
- Live mode reads the fixture registry that the launcher writes (`inspector/.fixtures`), as the
  recorder does.
- The wording test checks Bursar's own string values. It excludes the inspector's configuration
  details and the classifier fields that are passed through. The state labels of the existing
  `state()` read ("safe WETH") name the Safe; they make no claim.
- `npm audit`: one low-severity advisory in esbuild, a dev-only dependency through `tsx`.

Not claimed:
- public deployment (#9);
- an LLM agent (builder decision: deterministic);
- any wallet-wide assurance.

## PR #49 review (builder, 5 Dec, at `f490fcf`)

Conditional approval. Accepted: the demonstration in principle, the `buildAction()` reuse, the reuse
of the swap builder, the optional minimum output, the separation of historical and live evidence, no
silent fallback, the restored transcript, the agent run kept out of the default suite, and no
`FEEDBACK.md` change. The low-severity development-dependency finding is documented and deferred.
Two required corrections:

- **F1**: `mapVerdict` treated any decoded outer Roles-layer error as `rejected`.
  - **Fix:** `rejected` now needs one of these, matched on selector and name:
    - `ConditionViolation` with two arguments and a known status other than `Ok`;
    - `NoMembership` with no arguments;
    - `NotAuthorized` naming an address.
  - **Stays `inconclusive`:** `ModuleTransactionFailed`, `CalldataOutOfBounds`,
    `FunctionSignatureTooShort`, `MalformedMultiEntrypoint`, invalid arguments and wrapped errors.
  - **Unchanged:** the Solidity classifier.
  - Commit `e261429`, subtask 33.6.
- **F2**: before sending, the agent recomputes the canonical hash of its own action.
  - **Must match:** the answer's action hash; chain; `local-fork` source; Safe, agent, Roles module
    and role; and the block number and hash, compared with the fork's current block.
  - **Block recheck:** the expected block is passed into `execute()` and rechecked after the
    pre-execution reads, immediately before sending.
  - **Registration:** `forkChain()` now also compares the Roles module.
  - **Tests:** a different hash, Safe, agent, Roles module, role, chain, source or block makes the
    agent abstain and send nothing.
  - Commit `d65a7e4`, subtask 14.3.

**Evidence after the corrections, from commit `d65a7e4`:**
- `cd mcp && npx vitest run`: 62/62 on a fresh local fork.
- One agent run, recorded as
  [`mcp/evidence/agent-transcript-d65a7e4.json`](../../mcp/evidence/agent-transcript-d65a7e4.json):
  - rejected at 0.08 WETH (`AllowanceExceeded`), revised to 0.01 WETH;
  - executed transaction `0x787ee579…` in local-fork block 65,890,315, with every effect check held;
  - then no trade.
  - The transaction hash equals the original run's: the same fork, fixtures and calldata on anvil.
- The original transcript `mcp/evidence/agent-transcript.json` (commit `bfc4687`) is kept as
  historical evidence.

