<h1 align="center">Bursar</h1>

<p align="center">
  <strong>Financial permission verification for autonomous agents.</strong>
</p>

<p align="center">
  <em>Verify before you delegate.</em>
</p>

---

## Know what your agent can do with your treasury

An agent that trades for a treasury usually holds a role on the treasury's Safe, defined in Zodiac
Roles. The operator then needs to know three things: what does this role actually authorize, do its
restrictions hold when the agent tries something it should not, and what has *not* been checked?

Bursar answers those questions for one supported role on a registered demonstration Safe. It
inspects the deployed role at a stated block and compares it exactly with a documented preset. It
runs positive and negative controls from the agent's address and decodes why each one succeeded or
was rejected. It then reports three separate results, and gives "verified within scope" only when
all of them hold. Anything it cannot establish stays **unknown** or **inconclusive**, never a pass.
The same evidence is available to the agent itself, through two MCP tools.

It is not a general verifier for any Safe address. One demonstration Safe is deployed on Base
mainnet ([`docs/deployments/base-mainnet.md`](docs/deployments/base-mainnet.md)), and the interface
inspects its role live from public Base RPC endpoints. That live inspection is configuration
evidence only. The execution tests (the authorized swap and the rejected attacks) come from a
local Base fork and are shown as recorded evidence.

Bursar builds on Zodiac's permission infrastructure. Safe holds the funds, Zodiac Roles enforces the
permissions and Uniswap provides the financial action. Bursar brings configuration inspection,
reproducible execution tests and explicit verification criteria together in one workflow.

## Demonstration

| What | Status |
| --- | --- |
| ETHGlobal submission | Submitted (#22): [showcase](https://ethglobal.com/showcase/bursar-cidd4) |
| Video (2 to 4 minutes) | Uploaded with the submission (#21): the builder's own voice, 3:59.6, recorded before the Base mainnet deployment |
| Public interface | Live at [bursarprotocol.xyz](https://bursarprotocol.xyz) (#66; Netlify behind Cloudflare), serving `main` at `2a9c957`. Its live read of the demo Safe returned "matches preset" in 3 of 3 runs on 6 December (blocks 66,848,500 to 66,848,713). That is configuration evidence only; the execution evidence shown there is recorded local-fork evidence |
| Demo Safe on public Base | Deployed (#9): Safe [`0xB6591f7b…`](https://basescan.org/address/0xB6591f7bE87E41336793377d466f93D58f118db6), Roles [`0x13068210…`](https://basescan.org/address/0x13068210Fd608720C0134B4Ff25880Ed75456343); eleven transactions, read back at block 66,822,252; inspector "matches preset" at block 66,825,720. Configuration evidence only; no swap on mainnet |
| Local-fork evidence | Available now, in this repository (below) |

**The execution evidence in this README is local-fork evidence**: an anvil fork of Base mainnet at
block 65,890,000, run locally. The only public-chain evidence is the Base mainnet deployment and
its configuration match ([`docs/deployments/base-mainnet.md`](docs/deployments/base-mainnet.md)).

<table>
  <tr>
    <td width="50%" valign="top"><img src="app/e2e/screenshots/recorded-execution.png" width="100%" alt="Bursar interface: recorded local-fork evidence for the demo Safe, configuration matches preset, six of six controls with the expected outcome, verified within scope at the recorded local-fork block only" /></td>
    <td width="50%" valign="top"><img src="app/e2e/screenshots/recorded-drift.png" width="100%" alt="Bursar interface: the same demo Safe after the owner raised the role's allowance, permission mismatch and the earlier verification no longer applies" /></td>
  </tr>
</table>

<p align="center">
  <em>Screenshots of the interface showing recorded local-fork evidence (level C), taken by the
  end-to-end tests. Left: the demo Safe as configured. Right: the same Safe after the owner raised the
  allowance.</em>
</p>

## How it works

| Layer | Role in Bursar | Version on Base |
| --- | --- | --- |
| [Safe](https://safe.global/) | Holds the treasury; the owner signs configuration changes | Safe 1.4.1 L2 |
| [Zodiac Roles](https://docs.zodiac.eco/developers/roles) | Defines and enforces the agent's role onchain | Roles v2, mastercopy 2.1.1 |
| [Uniswap](https://uniswap.org/) | The supported financial action: one Universal Router swap | Universal Router 2.1.2, Permit2 |
| **Bursar** | Inspects the role, tests it, reports the three results | This repository |

**The supported preset.** The agent may make exactly one kind of call: a single-hop Uniswap v3 swap
of WETH for USDC in the 0.05% pool, through `execute` on the Universal Router, where the Safe pays and
the Safe receives, the total input stays within an allowance set by the owner (0.05 WETH in the demo),
and each swap states a price floor at or above the owner's floor. No other target, function or
command; no ETH value; no delegatecall. Token approvals are held by the owner; the role cannot
create or widen them. Condition tree and parameters:
[`docs/presets/uniswap-v3-single-hop.md`](docs/presets/uniswap-v3-single-hop.md).

Bursar is not the enforcement boundary. Zodiac Roles enforces the role onchain; Bursar reads and
tests what is enforced.

## Verification: three separate results

| Result | Question | Outcomes |
| --- | --- | --- |
| 1. Configuration match | Does the role, read at a stated block, match the preset exactly? | matches preset / permission mismatch / unknown |
| 2. Execution evidence | What happened to each control, simulated from the agent's address? | authorized action succeeded / expected rejection (reason decoded) / unexpected success / inconclusive |
| 3. Overall role verification | Is this a verified bounded role? | verified within scope / not verified |

"Verified within scope" requires all of: configuration "matches preset"; every named control with
its expected outcome and an established reason, at the same role and block; and the scope checks
(Safe, agent, membership, other roles) passed. A matching configuration alone, or passing tests
alone, never produces it.

The six named controls: the authorized swap, a token transfer, a changed recipient, a swap over the
allowance, a token approval, and an unapproved token. A rejection counts only when its revert is
decoded as the relevant Roles error; any unexplained failure is **inconclusive**.

The result names the Safe, Roles module, role key, agent and block, and lists what is outside the
verified scope: other authority paths (owners, other modules), other roles, other tokens and any
unsupported configuration. It is never wallet-wide assurance.

## Agent integration (MCP)

Bursar exposes its evidence to agents through a local MCP server (stdio), with two read-only tools:

| Tool | What it returns |
| --- | --- |
| `bursar_inspect` | The three results for the role of one supported Safe, with block, role and evidence mode |
| `bursar_test_action` | One exact proposed action (`to`, `value`, `data`, `operation`) simulated from the agent through the Roles module: authorized-in-simulation, rejected (decoded Roles error), inconclusive or unsupported |

Evidence modes: `live-fork` (a loopback anvil fork of Base from the pinned block, with a registered
demonstration Safe), `recorded` (only an exact match with a recorded scenario, labelled as such) and
`unsupported`. The server never signs or sends a transaction. Calling Bursar is an opt-in pre-flight
check by the agent; Zodiac Roles still enforces.

**Demonstrated agent run** (local fork,
[`mcp/evidence/agent-transcript-d65a7e4.json`](mcp/evidence/agent-transcript-d65a7e4.json)). A
deterministic, goal-driven agent (no language model) wants USDC in the Safe. It inspects its role,
proposes a swap above its allowance, receives a decoded Roles rejection, revises the input to an
amount inside the role, executes the permitted swap through `execTransactionWithRole`, checks the
balances and then decides not to trade again: one trade, one no-trade decision.

## Quickstart

Requirements: **Node.js 20.19 or later**, **Foundry 1.5.1**, `jq`, and `git`. The recorded run in
[`docs/spikes/17-testrun.txt`](docs/spikes/17-testrun.txt) used forge and anvil 1.5.1, Node.js
22.23.5 and npm 10.9.9.

```bash
git clone --recurse-submodules https://github.com/iam-dev/bursar.git
```

```bash
cd bursar
```

### Without an RPC

Run each block from the repository root. Installing dependencies and the first `forge build`
(compiler download) need network access; after that, these need no RPC.

```bash
forge build
```

```bash
script/demo.sh
```

```bash
cd app && npm ci && npx vitest run && npm run build
```

```bash
cd inspector && npm ci
```

```bash
cd mcp && npm ci && npm run test:unit
```

The MCP server imports the inspector and the app's recording code, so `inspector/` and `app/` need
their dependencies installed before the MCP tests run.

`script/demo.sh` prints the committed simulation records. The app tests use recorded evidence and a
fake RPC provider.

### With a Base mainnet RPC

Run each block from the repository root. Fork tests read Base mainnet state at the pinned block
through `BASE_RPC_URL`. Keep the URL private;
nothing here sends a transaction to Base.

```bash
export BASE_RPC_URL="YOUR_BASE_MAINNET_RPC_URL"
```

```bash
forge test
```

```bash
script/simulate.sh
```

```bash
cd inspector && npm ci && npx vitest run
```

```bash
cd mcp && npm ci && npx vitest run && BURSAR_AGENT_OUT=/tmp/agent-transcript.json npm run agent
```

`script/simulate.sh` rewrites the committed record `docs/spikes/05-simulation-records.json` (and
`--selftest` rewrites `docs/spikes/05-selftest-records.json`). To restore the committed version, run
`git checkout -- docs/spikes/05-simulation-records.json`; this discards any local edits to that file,
so commit or copy your own changes first. The agent run starts its own local anvil fork; set
`BURSAR_AGENT_OUT` outside the repository so the committed transcript is kept.

### Run the interface and the MCP server

```bash
cd app && npm run dev
```

Open http://localhost:5173/#/inspect: the inspector lists the recorded local-fork cases (the front
page is at `/`). A live inspection reads the registered demonstration Safe on Base mainnet from
public Base RPC endpoints.

The MCP server is the local `mcp/` package (not published to npm yet). Install the `app/`,
`inspector/` and `mcp/` dependencies first, then add it to your MCP client's configuration (stdio).
Use absolute paths: replace `/ABSOLUTE/PATH/TO/bursar` with your checkout's path.

```json
{
  "mcpServers": {
    "bursar": {
      "command": "/ABSOLUTE/PATH/TO/bursar/mcp/node_modules/.bin/tsx",
      "args": ["/ABSOLUTE/PATH/TO/bursar/mcp/src/main.ts"]
    }
  }
}
```

Tested on 6 Dec with the MCP SDK's stdio client, started from an unrelated directory: both tools
listed and `bursar_inspect` answered in recorded mode
([`docs/spikes/16-docs-audit-checks.txt`](docs/spikes/16-docs-audit-checks.txt)). The repository's
own client ([`mcp/src/agent/client.ts`](mcp/src/agent/client.ts)) starts the same server with an
absolute command, `src/main.ts` and the working directory `mcp/`. Without
`BURSAR_MCP_FORK_RPC` it answers from recorded evidence or as unsupported.

## Evidence

Recorded test run (17.1): Foundry 233 tests in 30 suites, inspector 42, app 88, MCP server 62 and
one agent run, all passed, plus the simulation and its self-test (tested commit `746fdd7`, code
identical to `2db429f`; Base fork block 65,890,000; summary in
[`docs/spikes/17-testrun.txt`](docs/spikes/17-testrun.txt)). CI runs these suites on every push
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)); the app suite has grown since, and CI
now also runs the front page's browser checks. Latest on `main`: CI run
[47611466505](https://github.com/iam-dev/bursar/actions/runs/47611466505) on commit `be61d1e`,
all passed: Foundry 233 in 30 suites, inspector 42, app 119, front-page browser checks 17, MCP
server 62, one agent run.

Four kinds of execution evidence are kept apart. None of them is execution on public Base.

| Kind | Mechanism | Where |
| --- | --- | --- |
| Unsigned simulations | read-only `eth_call` from the agent address | the interface's six controls ([`app/src/recorded/`](app/src/recorded)) |
| Foundry fork tests | calls as the agent address with `vm.prank`, not signed | `test/*.t.sol` |
| Signed local-fork controls | eight transactions signed with anvil's public development key on a loopback fork, chain ID 31337 | [`docs/spikes/06-signed-records.json`](docs/spikes/06-signed-records.json) |
| MCP agent execution | one transaction mined on a local fork from the agent address through Anvil account impersonation (`anvil_impersonateAccount`, `eth_sendTransaction`), not signed with a key | [`mcp/src/agent/chain.ts`](mcp/src/agent/chain.ts), [`mcp/evidence/agent-transcript-d65a7e4.json`](mcp/evidence/agent-transcript-d65a7e4.json) |

| Claim | Evidence (local fork) |
| --- | --- |
| An authorized swap by the agent succeeds | [`test/PositiveControl.t.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/test/PositiveControl.t.sol#L10-L31) |
| Prohibited actions revert for the relevant restriction, reason decoded | Fork tests from the agent address: [`test/CallLevelControls.t.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/test/CallLevelControls.t.sol) (transfer, `approve`, others) and [`test/ParameterControls.t.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/test/ParameterControls.t.sol) (over-allowance, unapproved token, others), run against the product preset; rejection attributed to the right layer: [`test/Attribution.t.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/test/Attribution.t.sol); the six controls as unsigned simulations with decoded reasons: [`app/src/recorded/demo.json`](app/src/recorded/demo.json) (definitions in [`test/NamedControls.t.sol`](test/NamedControls.t.sol)) |
| Prohibited actions also fail as transactions signed with the agent key (local fork, chain ID 31337): seven controls with the expected revert data, plus the authorized swap | [`script/signed-controls.sh`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/script/signed-controls.sh), records in [`docs/spikes/06-signed-records.json`](docs/spikes/06-signed-records.json) |
| The live configuration matches the preset exactly; modified ones do not | Inspector: [result rule](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/inspector/src/inspect.ts#L175-L181); recorded cases in [`app/src/recorded/`](app/src/recorded/) |
| Sequential spending cannot exceed the allowance, including after refills and failed executions | [`test/AllowanceSequenceFuzz.t.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/test/AllowanceSequenceFuzz.t.sol#L295-L334) |
| The agent cannot create or widen token approvals | Token-approval control above; approvals made by the owner in [`ownerCalls`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/UniswapV3SingleHopPreset.sol#L134-L163) |
| Changing the onchain configuration changes the result (drift) | [`test/PermissionDrift.t.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/test/PermissionDrift.t.sol#L77-L125), recorded replay [`app/src/recorded/drift.json`](app/src/recorded/drift.json) |
| A previously authorized swap fails after revocation | [`test/Revocation.t.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/test/Revocation.t.sol#L99-L151), recorded replay [`app/src/recorded/revocation.json`](app/src/recorded/revocation.json) |
| An agent changes its plan after a decoded rejection | [`mcp/evidence/agent-transcript-d65a7e4.json`](mcp/evidence/agent-transcript-d65a7e4.json) |
| Overall verification only when every condition holds | [`overallVerification`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/app/src/verification.ts#L82-L103) |

Design and investigation reports: [`docs/spikes/`](docs/spikes/); task specifications:
[`docs/specs/`](docs/specs/).

## Partner integrations

Line links are pinned to commit `2db429f`.

**Uniswap** (Universal Router 2.1.2 and Permit2 on Base; developer feedback in
[`FEEDBACK.md`](FEEDBACK.md))

- Router and Permit2 addresses: [`BaseAddresses.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/config/BaseAddresses.sol#L22-L23)
- The condition tree on `execute`: command `V3_SWAP_EXACT_IN` only, one input, the Safe as recipient,
  input within the allowance, minimum output above zero, the exact pair and fee tier, payer is the
  Safe, per-hop price floor: [`UniswapV3SingleHopPreset.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/UniswapV3SingleHopPreset.sol#L99-L117)
- The swap calldata the agent sends: [`swapCalldata`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/UniswapV3SingleHopPreset.sol#L84-L97)
- Decoding of router and Permit2 errors (`V3TooLittleReceivedPerHop`, `AllowanceExpired`,
  `InsufficientAllowance`): [`KnownErrors.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/sim/KnownErrors.sol#L41-L49)

**Zodiac Roles** (v2, mastercopy 2.1.1)

- Mastercopy pin: [`BaseAddresses.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/config/BaseAddresses.sol#L13)
- Applying the preset: `setAllowance`, `scopeTarget`, `scopeFunction` and `assignRoles`:
  [`ownerCalls`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/UniswapV3SingleHopPreset.sol#L134-L163)
- Decoding Roles errors (`ConditionViolation` with its status, `NoMembership`):
  [`KnownErrors.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/sim/KnownErrors.sol#L24-L25); classification of each outcome:
  [`Classifier.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/sim/Classifier.sol#L119-L135)
- The agent executing through the role: [`execTransactionWithRole`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/mcp/src/agent/chain.ts#L41-L52)
- Revocation and allowance change: [`RevokeMembership.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/RevokeMembership.sol#L12-L17),
  [`RaiseAllowance.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/RaiseAllowance.sol#L14-L16)

**Safe** (1.4.1 L2)

- Demo Safe and Roles module deployment, module enabled by the Safe:
  [`DeployFixture.s.sol`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/script/DeployFixture.s.sol#L40-L45)
- Inspector checks of the Safe's version and enabled modules (other authority paths):
  [`inspect.ts`](https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/inspector/src/inspect.ts#L265-L280)

## Limitations

- **One supported configuration.** One preset, one role, the registered demonstration Safe. Any
  other Safe, role, module version or configuration is reported as unknown or unsupported, never
  verified. Live simulation on arbitrary pasted Safes was dropped from this hackathon scope.
- **Execution tests on a local fork.** The positive and negative controls ran on a local fork of
  Base at block 65,890,000. The Base mainnet deployment (#9) gives configuration evidence only, so
  "verified within scope" is not established on the public chain. The public interface (#11) is
  pending.
- **Live reads grow with time.** Each live inspection replays the Roles history from block
  66,821,910 in `eth_getLogs` requests of 1,000 blocks, about two more per hour. Free public
  endpoints may slow down or rate-limit it; the interface then shows "unknown", not a false result.
- **Calldata, not outcomes.** Roles conditions check what the agent sends, not prices or slippage.
  The preset's per-hop price floor and the router's own checks bound the swap's parameters; Bursar
  does not protect against trading losses.
- **One role, not the wallet.** Safe owners, other modules and other roles are listed as outside the
  verified scope. Bursar does not certify wallet security.
- **Drift is detected on inspection**, not monitored continuously.
- **Not exhaustive.** Bursar is a specialized verifier built on existing tools; originality is not
  claimed exhaustively and commercial demand is unvalidated. Comparison with Zodiac's tooling and
  prior work: [`docs/decisions.md`](docs/decisions.md) (5 December 2026, competitive validation).

## AI-use disclosure

AI tools were used throughout; the builder made every decision on scope, direction and wording, and
AI output was reviewed before it was kept. The full record is [`AI-USE.md`](AI-USE.md).

- **Before kickoff** (November 2026 to 3 December 18:00 Netherlands time): planning, research and
  branding only, with ChatGPT and Claude: idea validation, task list and execution plan, competitive
  analysis, brand strategy, visual brand guide and copy. A retired logo is described on the board as
  AI-generated; the tools behind the retired poster and the wordmark artwork are still to be
  confirmed. No project code was written before kickoff.
- **After kickoff:** Claude Code wrote most of the code, tests, scripts and documents in this
  repository under the builder's review, task by task (spec first, one branch and pull request per
  task); ChatGPT was used for reviews and some drafts (among them the original `README.md` draft,
  `docs/WHY-BURSAR.md` and its illustrations), which the builder relayed. Every session is a row in
  the build log.
- **Disclosure and eligibility:** the builder disclosed the pre-kickoff planning and branding work
  to ETHGlobal and received confirmation of Classic track eligibility (recorded 4 December in
  [`docs/kickoff-gate.md`](docs/kickoff-gate.md), confirmed again by the builder on 6 December;
  [`AI-USE.md`](AI-USE.md#disclosure-status), [`docs/decisions.md`](docs/decisions.md)).
- **Still open, for the builder to confirm:** the tools behind individual pre-kickoff artwork (the
  retired poster and the wordmark artwork, above), and whether organizer guidance covers using
  that artwork in the submission. Eligibility confirmation is not claimed as approval of any
  specific artwork.

## Documentation

| Document | Contents |
| --- | --- |
| [`docs/decisions.md`](docs/decisions.md) | Every scope and design decision, with the builder's reviews |
| [`docs/specs/`](docs/specs/) | Task specifications with subtasks and verification commands |
| [`docs/spikes/`](docs/spikes/) | Investigation reports and recorded test runs |
| [`docs/presets/`](docs/presets/) | The supported preset and allowance mechanics |
| [`FEEDBACK.md`](FEEDBACK.md) | Uniswap developer feedback |
| [`docs/WHY-BURSAR.md`](docs/WHY-BURSAR.md) | Product rationale (3 December 2026) |
| [`AI-USE.md`](AI-USE.md) | AI-use record |
| [`CLAUDE.md`](CLAUDE.md) | Project context, scope and engineering rules |

## License

[MIT License](LICENSE)

---

<p align="center">
  <strong>Verify before you delegate.</strong>
</p>

<p align="center">
  <sub>Built for ETHGlobal Agentic Markets 2026.</sub>
</p>
