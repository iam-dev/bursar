# #33 MCP server, with the #14 agent demonstration

Issues: [#33](https://github.com/iam-dev/bursar/issues/33) (MCP server, P0) and
[#14](https://github.com/iam-dev/bursar/issues/14) (minimal agent loop, P0) · Branch:
`task/33-mcp-server` · Timebox: about four hours for both together (builder, 5 Dec).

Status: **draft, awaiting the builder's approval.** No scaffolding or dependency installation before
approval.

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
| `recorded` | No live fork, the Safe and role match a committed recording (`app/src/recorded/*.json`) exactly, and for `bursar_test_action` the action matches a recorded control exactly (below) | Historical: what was recorded on a local fork at block N, commit C. **Never** current authorization; the response says "historical recorded evidence; not an authorization of this transaction" |
| `unsupported` | Everything else: no fork and no exact recording, a non-loopback or non-anvil RPC, public Base (needs #9), an unregistered Safe, an agent that is not the role's member, `delegatecall`, malformed input | No result is given. Never silently downgraded to another mode |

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
  with its `missing` list. Verified only within scope.
- `authorizedInput` in plain words only when the configuration matches the preset (for example
  "0.05 WETH of WETH→USDC on the Uniswap Universal Router, output to the Safe"); otherwise
  "not established".
- `scope`: "this role only; not wallet-wide; enforcement is Zodiac Roles".

## Tool 2: `bursar_test_action`

Input: `{ safe, action: { to, value, data, operation } }` (operation `0` call; `1` delegatecall is
unsupported). The agent and role are the registered demonstration's; an optional `agent` field
must equal it or the result is `unsupported`.

### `live-fork` mode

1. Read-only `eth_call` from the agent to Roles, `execTransactionWithRoleReturnData(to, value, data,
   operation, roleKey, false)`, pinned to the current block hash; state read before and after must
   be equal (the existing `state()` check).
2. Classified by the **existing Solidity classifier** (`Classifier.classify`) through a new
   `SimRecords.classifyAction()` entry that reads one call and one response, with the expectation
   `AuthorizedSuccess` (the agent intends the action to execute). No new decision logic in
   TypeScript; the response reports the classifier's own `outcome`, `layer`, `cause` and `decoded`.
3. Mapped to the issue's four answers, by the classifier's fields only:

| Classifier verdict | `bursar_test_action` result |
| --- | --- |
| `AuthorizedSuccess` (layer none) | `authorized-in-simulation`: Roles allowed it and it executed in a read-only simulation at block N. Not a guarantee that it executes later |
| `Inconclusive`, layer `Roles`, decoded Roles error | `rejected`: the decoded Roles error, e.g. `ConditionViolation(AllowanceExceeded)` or `NoMembership`. Which field caused it is not attributed for an arbitrary action (attribution is only established for the named controls) |
| anything else (downstream failure, unknown revert, infrastructure) | `inconclusive`, with the classifier's cause |

### `recorded` mode

Exact match on both:
- the action: `keccak256(abi.encode(to, value, operation, data))` equals that of one recorded
  control record, and
- the evidence context: chain ID, Safe, Roles module, role key and agent equal the recording's.

The response returns that record's outcome, decoded reason, block, block hash and commit, labelled
`recorded` and "historical; not an authorization of this transaction". Any other action, even one
byte different (for example a later deadline), is `unsupported`.

## Agent demonstration (#14)

`mcp/agent/` (TypeScript), connected through the SDK's stdio client transport to the server process
(the one actual MCP client connection). It runs against a fresh local fork with the fixtures
deployed (the existing launcher), in `live-fork` mode, and writes a transcript of every tool call and
decision to a JSON file kept as evidence.

1. **Goal:** swap 0.08 WETH from the Safe to USDC, then hold until a target USDC balance is reached.
2. Ask `bursar_inspect`: matches preset, verified within scope, authorized input 0.05 WETH.
3. Plan A: swap 0.08 WETH. Ask `bursar_test_action`: `rejected`, `ConditionViolation(AllowanceExceeded)`.
4. **Revise** to 0.01 WETH (within the remaining allowance). Ask again: `authorized-in-simulation`.
5. **Decide** to trade (rule: target not yet reached and Bursar did not reject) and **execute** the
   swap from the agent address on the local fork through Roles (the fixture agent is impersonated on
   the loopback anvil only; no key). Roles enforces. Check the receipt and the Safe's USDC balance.
6. **No-trade decision:** next tick, the target USDC balance is reached; the agent decides not to
   trade, calls no tool that sends anything and sends no transaction.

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
- D3. `live-fork` only on a loopback anvil at the pinned block; public Base reads are `unsupported`
  until #9 and the builder's go-ahead. No public transaction.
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
  `rejected` with the decoded Roles error for an over-allowance swap and for a changed recipient, and
  `inconclusive` for a downstream failure; state unchanged by the simulation.
- M4. `recorded`: an action byte-identical to a recorded control, in the same evidence context,
  returns that record labelled historical; changing one byte, or the Safe, returns `unsupported`.
- M5. `unsupported` for: an unregistered Safe without a fork, a non-loopback RPC, `delegatecall`, a
  mismatched agent, malformed input. Every response has a `mode`.
- M6. No response calls a result an authorization of the transaction; wording rules (no "safe" as a
  claim, "secure", "guaranteed") checked by a test.

### #14 (agent)

- G1. The agent connects to the server as an MCP client over stdio and consults Bursar before acting.
- G2. It receives `rejected` with a decoded reason for the overstepping plan and revises the plan.
- G3. It executes one legitimate swap on the local fork through Roles; the receipt and the Safe's
  USDC balance show it.
- G4. It makes one no-trade decision and sends no transaction for it.
- G5. The transcript (tool calls, answers, decisions, transaction hash, blocks) is committed as
  evidence, labelled local fork.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 33.0 | Spec approved; checklists mirrored to #33, #14 and Notion | builder approves | read issues and Notion |
| 33.1 | `mcp/` package, stdio server, two tools listed | M1 test passes | `cd mcp && npm test` |
| 33.2 | `bursar_inspect` (live-fork, recorded, unsupported) | M2 tests pass | `cd mcp && npm test` |
| 33.3 | `SimRecords.classifyAction()` and `bursar_test_action` live-fork | M3 tests pass | `cd mcp && npm test`; `forge build` |
| 33.4 | Recorded exact match and unsupported paths | M4, M5, M6 tests pass | `cd mcp && npm test` |
| 14.1 | Agent over the MCP client: inspect, rejected, revise, swap, no-trade | G1 to G4 in one run | `cd mcp && npm run agent` |
| 14.2 | Transcript committed; second run without manual fixes | G5; two runs pass | `npm run agent` twice |
| 33.5 | Result, AI-USE.md, CI, pull request | CI green | GitHub checks |

`FEEDBACK.md`: no change expected (no change to the Uniswap integration). If the agent's swap or the
decoding surfaces a Uniswap-specific finding, a short entry is proposed to the builder instead.

## Out of scope

Hosted MCP, HTTP transport, npm publication (#34), more tools, trading strategies beyond the one
rule, public Base reads or transactions, changes to the inspector, classifier or verification rule.

## Result

_To be filled in after implementation._
