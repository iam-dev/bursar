# #9 Deploy the supported Safe and Roles configuration (spec)

Drafted Fri 4 December 2026, about 23:59, by Claude Code. Amended Sat 5 December, about 00:10,
after the builder forwarded an independent ChatGPT review of the draft at `6d45522` (verdict:
conditional approval, seven required amendments F1 to F7; section "Review amendments" maps each
to its place here). **Status (6 December, builder's review of PR #68 at `1ec2ec7`): 9.0, 9.1 and 9.2 accepted;
manifest `0x4e588621…5fb010` (source commit `e0705eb`) reviewed. 9.3 to 9.6 open: nothing may be
broadcast until the builder separately authorizes that exact manifest hash and fresh mainnet
pre-checks pass.** Issue:
[#9](https://github.com/iam-dev/bursar/issues/9). Branch: `task/9-deploy`.

**Goal:** one demo Safe on Base mainnet with a Roles v2.1.1 module and the #7 preset applied,
deployed reproducibly, with every address, transaction hash and check recorded, so that #10 has a
real role to inspect. The aim is one reproducible, inspectable deployment of eleven transactions,
not a general deployment framework.

**Nothing in this spec authorises a broadcast.** A Base mainnet transaction is sent only after
the builder's separate, explicit authorization of one reviewed deployment manifest, identified by
its hash (9.3). The builder signs locally. This cloud session never holds a signing key.

## "Done when" (Notion, issue #9)

> Demo Safe live on the accepted network with the preset applied and addresses recorded.

Additional criteria on the issue (3 and 4 December), kept as they are: transaction hashes,
contract versions and reproducible instructions recorded; the five preconditions of the preset
checked and recorded before the owner calls (fresh role key, allowance key not shared, agent
without other authority, agent is an externally owned account, module wiring); the six owner calls
applied in the order of `ownerCalls`, membership last; an unexpected existing grant stops the
deployment.

## Decisions (builder, via the forwarded review, 5 December)

| # | Decision | Value |
| --- | --- | --- |
| 1 | Who broadcasts | The builder, locally. Keys in the cloud session are removed from scope. |
| 2 | Owner and agent | Two distinct throwaway externally owned accounts, generated and held by the builder. **Public addresses still to be supplied**; the review's two placeholders were not filled in. |
| 3 | Demo funds | 0.03 WETH, transferred to the Safe last. |
| 4 | Preset parameters | `demoParams()` unchanged: role key `keccak256("bursar.spike4.agent")`, allowance key `keccak256("bursar.spike4.WETH")`, WETH to USDC, fee 500, floor 1,000 USDC per WETH, one-off authorized input 0.05 WETH. |
| 5 | Permit2 expiry | 30 days, resolved once into an absolute timestamp in the manifest. |
| 6 | Branch | `task/9-deploy` may be created and pushed. |

The authorized input (0.05 WETH) is not the Safe's balance (0.03 WETH). WETH added to the Safe
later becomes spendable under whatever authorization remains. 0.03 WETH covers three 0.01 WETH
swaps in input terms, gas aside, if the market allows them to execute.

## Not in scope

- The inspector (#10), the interface, the agent loop, revocation (#13).
- Any change to the preset or to `src/presets/`.
- A second network; periodic allowances; a second role; new Bursar contracts.
- Contract verification on Basescan: Bursar deploys no contract of its own.
- **A positive-control swap on Base mainnet.** The live allowance and funds are kept for the
  inspector and the demonstration. The positive control runs on the rehearsal fork only.
- **Automatic recovery or resumption** of a partly completed deployment (F2).
- Signing keys in the cloud session, in a `.env` file read by the deployment tool, or on a
  command line.

## The eleven transactions

All sent by the owner key. Order unchanged from the draft; funding is last, so no demo funds are
in the Safe before the permission checks pass.

| # | Transaction | Check after it (at that block) |
| --- | --- | --- |
| 1 | `SafeProxyFactory.createProxyWithNonce` (Safe 1.4.1 L2 singleton, owners = [owner], threshold 1, fallback handler as in the tests) | code at the predicted address; proxy points at the singleton; owners, threshold; no module, no guard; fallback handler as expected |
| 2 | `ModuleProxyFactory.deployModule` (Roles v2.1.1 mastercopy; owner = avatar = target = the Safe) | code at the predicted address equals the minimal proxy of the mastercopy; owner, avatar, target |
| 3 | Safe `enableModule(roles)` | module list is exactly [roles] |
| 4 | Safe: WETH `approve(Permit2, 0.05)` | ERC-20 allowance |
| 5 | Safe: Permit2 `approve(WETH, router, 0.05, expiry)` | Permit2 amount, expiry, nonce |
| 6 | Safe: Roles `setAllowance` (0.05, no refill) | the five-field allowance record |
| 7 | Safe: Roles `scopeTarget(roleKey, router)` | none readable; evidence is the event |
| 8 | Safe: Roles `scopeFunction` (the twelve-node tree) | none readable; evidence is the event. Then the **pre-membership gate** below |
| 9 | Safe: Roles `assignRoles(agent)`, last permission transaction | agent not a Safe owner, not a Safe module; agent has no code |
| 10 | WETH `deposit` of 0.03 ETH by the owner | owner's WETH balance |
| 11 | WETH `transfer(safe, 0.03)` | Safe WETH balance equals 0.03 |

Safe transactions 3 to 9 use the owner's pre-validated signature (r = owner, s = 0, v = 1), valid
because the owner is the sender. All calldata is therefore fixed before anything is signed.

**Safe execution success (F4).** For each of transactions 3 to 9 the tool requires, in this
order: receipt status 1; an `ExecutionSuccess` log emitted by the Safe in that receipt; no
`ExecutionFailure` log; the state check of the table. Any miss stops the run. (With `safeTxGas`
and `gasPrice` zero, Safe 1.4.1 also reverts the outer transaction when the inner call fails;
the event check does not rely on that.)

**Pre-membership gate (F6), after transaction 8 and before 9**, all read at one block: Safe
owners = [owner], threshold 1, complete module list = [roles], guard slot empty, fallback handler
as expected; Roles owner = avatar = target = the Safe; the agent has no default role on the
module and is not an enabled module of it; the Roles events since the module's creation block
are exactly the expected set (setup events, then `SetAllowance`, `ScopeTarget`, `ScopeFunction`),
so no other role, member or grant was added; the agent address has no code at that block. The
agent's lack of code is recorded as an observation at a block. That the agent is an
independently generated key held by the builder is the builder's statement, recorded as such.

## Tool

`script/DeployBase.s.sol` holds the plan and every check in Solidity, so the fork tests run the
same code. `script/deploy-base.sh` is the only supported entry point and has four modes, never
inferred from the environment:

| Mode | RPC | Signer | What it does |
| --- | --- | --- | --- |
| `--plan` | `BASE_RPC_URL`, read-only | none | writes the manifest (below) and prints its hash |
| `--rehearse <manifest>` | its own anvil on loopback, forked from `BASE_RPC_URL` at the latest block | none: anvil impersonation of the owner address. **Refuses to start if any signing variable is set** (`OWNER_PRIVATE_KEY`, `AGENT_PRIVATE_KEY`, `ETH_KEYSTORE_ACCOUNT`, `ETH_PASSWORD`, `ETH_FROM`) | sends the manifest's eleven transactions with every check, then the positive control, writes `docs/deployments/base-mainnet-rehearsal.txt` |
| `--broadcast <manifest> <manifest-hash>` | `DEPLOY_RPC_URL` (must not be loopback) and `TRUSTED_BASE_RPC_URL` (a second, independent provider) | an encrypted local Foundry keystore (`--account`, password asked interactively) | the pre-checks, a typed confirmation of the manifest hash, then the eleven transactions one at a time with the check after each |
| `--verify <record>` | any read-only Base RPC | none | repeats the read-back from the record at one stated block |

**Network identity (F1).** Chain ID 8453, code hashes and predicted addresses are the same on any
fork of Base, so none of them, and no typed confirmation, shows that an endpoint is Base mainnet.
The draft's claim to the contrary is withdrawn. What the tool does instead: rehearsal and
broadcast use different variables and the rehearsal mode cannot reach a signing key; `--broadcast`
refuses a loopback URL and a node that answers `anvil_nodeInfo`; and it compares chain ID and the
hash of one recent block between `DEPLOY_RPC_URL` and `TRUSTED_BASE_RPC_URL`, stopping on a
difference. **Limit:** this raises the bar only. An RPC endpoint cannot be authenticated from
inside the tool; the builder chooses two providers they trust.

**Manifest (F3).** `--plan` writes `deployments/base-mainnet.manifest.json` once: chain ID and
network name; owner and agent; the Safe salt nonce and the module salt; predicted Safe and Roles
addresses; the preset parameters; the Permit2 expiry as an absolute timestamp; the eleven calls
in order (target, value, calldata, gas limit); the funding amount; the fee cap per gas and the
resulting maximum L2 gas spend; the source commit. Its hash is `keccak256` of the ABI encoding of
those fields, computed in Solidity. `--rehearse` and `--broadcast` take the file, rebuild the plan
from its inputs, and stop unless the rebuilt calls and hash equal the file's; they never
recompute the expiry or anything else from the clock. `--broadcast` also needs the hash as an
argument and stops unless `src/`, `script/`, `lib/` and `foundry.toml` are unchanged since the
manifest's commit. The builder authorizes one hash. A changed parameter means a new plan, a new
rehearsal and a new authorization.

**Cost.** The gas limits are fixed per transaction in the manifest (about two to three times the
gas measured on the fork); maximum L2 spend = sum of limits x fee cap, enforced by the flags on
each send. The fee cap is set once by `--plan`: three times the base fee at that moment, rounded
up to 0.1 gwei (or `MAX_FEE_PER_GAS_WEI`). A base fee above the cap stops the pre-checks. The L1 data fee on Base is charged
separately and is not capped by those flags: the plan reports an estimate from the chain's gas
price oracle, labelled as an estimate. The pre-check requires the owner's balance to cover
funding + maximum L2 spend + twice that estimate.

**Pre-checks (stop on any failure, send nothing).**

- Chain ID 8453 and the two-endpoint comparison above.
- Dependency fingerprints (F5), expected values taken from the pinned fork block the tests ran
  against, observed values recorded at the pre-check block:

  | Dependency | Checked |
  | --- | --- |
  | Safe L2 singleton | address, code hash, `VERSION()` = 1.4.1 |
  | Safe proxy factory | address, code hash, proxy creation code hash |
  | Safe fallback handler | address, code hash |
  | Roles mastercopy | address, code hash |
  | Module proxy factory | address, code hash |
  | Universal Router | address, code hash (version 2.1.2 by the address record of #4) |
  | Permit2 | address, code hash |
  | WETH | address, code hash, decimals 18 |
  | USDC | address, proxy code hash, implementation address and its code hash, decimals 6 |
  | Pool | address = `factory.getPool(WETH, USDC, 500)`, token0, token1, fee, code hash |

  A proxy's own code hash and its implementation's identity are recorded separately. These checks
  show the dependencies are the ones the tests ran against at the pinned block. They are not a
  source-to-bytecode claim (#37 stays open).
- Predicted Safe and module addresses have no code and nonce 0.
- Agent: not zero, not the owner, not the predicted Safe or module, no code.
- Owner balance (above).
- Pool spot price above the floor, **and (F7)** a simulated 0.01 WETH positive control: in
  `--rehearse` it is executed on the fork through the deployed role (input, USDC received,
  effective price, block, result recorded). The 1,000 USDC floor is the owner's lower bound on
  the price per hop. It is not slippage protection and not protection against trading losses.

**On any failure after the first transaction (F2):** stop; send nothing more; keep every
confirmed hash and receipt in `deployments/base-mainnet.partial.json`; print which steps
completed and the state read at the last block. The tool has no resume mode and never repeats an
owner call: a repeated `setAllowance` or approval could restore authorized input an agent had
already used. `--broadcast` refuses to start when the predicted Safe already has code. Recovery
transactions, or a new salt, need the builder's separate approval and a new manifest.

**Read-back and record.** After transaction 11 the tool reads everything at one block (number,
hash, timestamp recorded) and writes `deployments/base-mainnet.json`:

| Group | Fields |
| --- | --- |
| Network | chain ID, name |
| Build | commit, forge and solc versions |
| Deployment | Safe, Roles, owner, agent |
| Dependencies | addresses, versions, expected and observed code hashes |
| Parameters | role key, allowance key, pair, fee, floor, authorized input |
| Allowance | the five-field Roles record |
| Approvals | ERC-20 allowance; Permit2 amount, expiry, nonce |
| Transactions | the eleven hashes, receipt status, block number, block hash, gas used, fee |
| Permission evidence | per Roles event: emitter, transaction hash, log index, topic |
| Read-back | block number, block hash, timestamp |
| Funding | expected and observed Safe WETH balance |
| Approval | manifest hash |

Integers that can exceed 2^53 are written as decimal strings; receipt fields stay the
hexadecimal strings the node returned. No key, password, keystore path or
RPC URL is written to any file or printed; the scripts do not use `set -x`.

The read-back is deployment acceptance for #9. It is **not** the inspector and gives no "matches
preset" result: #10 reads the chain itself and must not treat this record, or a matching
condition-tree fingerprint, as evidence of the live configuration. It is also configuration
evidence on a public chain only; the execution-test evidence of #9 comes from the local fork.

## Key handling

| Place | Allowed |
| --- | --- |
| Claude Code cloud session | public addresses, read-only RPC, fork rehearsal |
| Builder's machine | signing, with an encrypted Foundry keystore (`cast wallet import`), password typed at the prompt |
| Repository, Notion, chat | public addresses, hashes, records. Never a key or seed phrase |

The owner needs ETH for 0.03 funding plus gas. The agent needs no ETH for #9.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 9.0 | Spec, amendments and decisions | this file amended and approved; decisions in `docs/decisions.md`; checklist on issue #9 and the Notion task | builder approval in the session |
| 9.1 | Script and fork tests | `script/DeployBase.s.sol`, `script/deploy-base.sh`; `test/DeployBase.t.sol` on the pinned fork: the plan's eleven calls produce the expected state, logs and literals of #7; a 0.01 WETH positive control through the deployed role; the manifest hash changes with every input; each pre-check stops the run (code at a predicted address, agent with code, agent = owner, floor above the pool price, a changed dependency code hash); a failing Safe inner call is detected; an unexpected Roles event fails the pre-membership gate; the fingerprints match at the pinned block | `forge test --match-contract DeployBaseTest -vv` |
| 9.2 | Plan and rehearsal | with the builder's two addresses: `--plan` writes the manifest; `--rehearse` passes every check and the positive control; `docs/deployments/base-mainnet-rehearsal.txt` holds the manifest hash, all check results, predicted addresses, estimated cost, maximum authorized spend and the local command | the two commands; the builder reads the file |
| 9.3 | Broadcast | **only after the builder's explicit authorization of the manifest hash.** Run by the builder locally; eleven transactions confirmed, each with its check | `script/deploy-base.sh --broadcast <manifest> <hash>` |
| 9.4 | Record and independent read-back | `deployments/base-mainnet.json` and `docs/deployments/base-mainnet.md` committed; `--verify` repeats the read-back from this session at a stated block | the command, block number shown |
| 9.5 | `FEEDBACK.md` | the "no public-chain deployment yet" lines name the deployment and its record, and keep public-chain configuration evidence apart from fork execution evidence; no other change | `script/check-feedback.sh` |
| 9.6 | Result and mirroring | `docs/deployments/base-mainnet.md` maps the "done when" and each criterion to its evidence; `.env.example`; `AI-USE.md`; checklists; full suite, simulator and signed controls unchanged; pull request | `forge fmt --check && forge clean && forge test` |
| 9.7 | Public registry and live inspection (builder approval in the session, 6 Dec, after the deployment) | `PUBLIC_REGISTRY` holds the deployed Safe with the identities and Roles creation block of `deployments/base-mainnet.json`; the inspector returns "matches preset" for it from two independent public endpoints, recorded as public-chain configuration evidence apart from fork execution evidence; the app's default endpoints, log chunk and the documented CSP allow that live read | `npx tsx inspector/src/cli.ts --rpc <primary> --secondary-rpc <secondary> --safe <Safe>`; inspector and app tests |
| 9.8 | Live read on the hosted build: rate-limit retry for `eth_getLogs` (builder approval in the session, 6 Dec, after submission) | The hosted build (Netlify) read the demo Safe as "unknown": tenderly answers a browser origin with HTTP 429 in short bursts (one 429 in 20 fast 1,000-block requests; a retry after 1 s succeeds). `fetchLogs` retries a chunk only on a rate-limit signal (HTTP 429 or JSON-RPC -32005), at most 3 times (0.5, 1, 2 s); any other error fails at once, and every retried answer passes the same range and block-hash checks. Hosted live read returns "matches preset" | `npm run test:unit` in `inspector/` (retry tests); production build in a browser against both providers |

## As built (9.1, 5 December)

| Piece | File |
| --- | --- |
| Plan, predicted addresses, manifest hash, fingerprints, pre-checks, state checks, Roles event gate | `script/DeployPlan.sol` |
| Read-only entry points (plan, manifest reload, checks, read-back writer) | `script/DeployBase.s.sol` |
| Launcher: `--plan`, `--rehearse`, `--broadcast`, `--verify`, `--selftest` | `script/deploy-base.sh` |
| 26 fork tests at the pinned block | `test/DeployBase.t.sol` |

No Solidity function broadcasts: the launcher sends the manifest's calldata itself, one
transaction at a time, so what is signed is exactly what the manifest lists.

**Amendments after the builder's review of `ff1c677` (5 December):**

| Finding | As built |
| --- | --- |
| F1 manifest can change after approval | The manifest is copied into the run directory as a read-only file; that copy is validated (rebuilt byte for byte, hash) and every transaction field is loaded into memory once. Only the in-memory fields are sent. The copy's SHA-256 is checked before each step. |
| F2 uncertain submission | Broadcast signs first (`cast mktx`), writes the transaction hash, then publishes; rehearsal writes the hash returned on submission. The receipt is then polled. A stop is recorded as `not-submitted`, `submitted-unconfirmed` (hash kept, "do not resend"), `confirmed-reverted` or `confirmed-check-failed`. Nothing is retried. `--broadcast` refuses a non-empty `deployments/base-mainnet.work`. |
| F3 history versus current state | `--verify` is historical only: it reads at the record's read-back block, requires that block's hash, requires each recorded transaction to be the manifest's step (sender, destination, value, calldata), mined with status 1 in the recorded block, and the state read there to equal the record. Current state is #10's. |
| F4 rehearsal isolation | Anvil starts on a random free loopback port; the launcher requires that the listener on that port is the process it started. |
| F5 expenditure | Output says "maximum L2 execution expenditure" (capped), "L1 data fee: estimate, NOT capped", and that there is no strict cap on total cost. |

Exercised on a local fork with placeholder addresses (not the builder's; not evidence for 9.2):
the full run including a historical verification of the rehearsal record after the positive
control changed the state; a negative control in every rehearsal (a record with steps 4 and 5
swapped is refused); a stop with mining halted before step 5 (`submitted-unconfirmed`, hash kept,
four receipts); a stop after an injected agent code at step 6 (`confirmed-check-failed`, six
receipts); a tampered manifest; a signing variable in a rehearsal; a loopback URL, a wrong hash
and a non-empty work directory for a broadcast; `--selftest` (6 receipt, 2 frozen-copy and 2
stop-record cases). **Not exercised:** `--broadcast` beyond its refusals (needs a keystore, two
providers and an authorization), and `--verify` against Base mainnet (needs a deployment).

**Amendments after the builder's review of `175dc04` (6 December):** approved for integration and
the actual-address rehearsal only; no public transaction authorized.

| Finding | As built |
| --- | --- |
| F1 integrate main | `main` (`b42b94b`) merged into the branch without rebasing (`24ccaa5`); both sides of the logs kept in date order; `forge test` 259 passed on the merged tree. |
| F2 actual-address manifest and rehearsal | Done (`1ec2ec7`): owner `0x9a464B25A4E90803cAFf7182984587B9a0Cea726`, agent `0x4ffd9c5a5397fcC4E6eD7Fd1d1B01B3fd21227D4`; manifest hash `0x4e588621b92a6ca2fd547e68d3b245e0cfc5cf6fa9c70109ee46702dff5fb010` (commit `e0705eb`); predicted Safe `0xB6591f7bE87E41336793377d466f93D58f118db6`, Roles `0x13068210Fd608720C0134B4Ff25880Ed75456343`; rehearsal on a local fork of Base at block 66,799,245 passed (record: `docs/deployments/base-mainnet-rehearsal.txt`). Owner balance at the time 0.0099 ETH against about 0.030455 ETH required: not sufficient. |
| F3 signing sequence | `--rehearse-signing`: a disposable keystore created and deleted by the run, a manifest planned with its address as owner, the eleven transactions sent through the broadcast's keystore branch (`cast mktx`, hash written, `cast publish`); the hash written before publication equals the mined hash for every step. Record: `docs/deployments/base-mainnet-signing-rehearsal.txt`. `--broadcast` unchanged. |
| F4 Safe execution events in verification | `verify_record` (used by `--verify` and by every rehearsal) requires one `ExecutionSuccess` from the Safe and no `ExecutionFailure` for steps 3 to 9, as the broadcast already did. Exercised on real receipts in the signing rehearsal; the failure cases of `check_safe_receipt` are covered by `--selftest`. No negative control with an actual failed Safe step is run. |

**Builder's review of PR #68 at `1ec2ec7` (6 December, about 11:11 Netherlands time):** CI green;
approved for merge. F1 to F4 accepted; the actual-address rehearsal and the disposable-keystore
signing rehearsal accepted; no further deployment implementation changes required. The manifest is
not to be regenerated without need. Funding of the owner and confirmation of both wallet
identities are the builder's, locally. 9.3 needs the builder's separate explicit authorization of
the exact reviewed manifest hash and successful fresh mainnet pre-checks. After a broadcast: keep
all eleven transaction hashes and receipts; verify independently through the second RPC provider;
record the actual deployment block, block hash and addresses; populate `PUBLIC_REGISTRY`; verify
the live inspector configuration; update README, `FEEDBACK.md` and the submission's deployment
wording. Public-chain configuration evidence stays apart from recorded fork execution evidence. No
live swap, automatic recovery, repeated owner call, unrelated refactoring or new feature.

## Review amendments

| Finding | Where it is met |
| --- | --- |
| F1 wrong-chain claim | "Network identity"; separate variables; rehearsal refuses signing variables |
| F2 partial deployment | "On any failure"; no resume mode; "Not in scope" |
| F3 frozen plan | "Manifest" |
| F4 Safe execution success | "Safe execution success" |
| F5 fingerprints | pre-check table |
| F6 freshness and other authority paths | "Pre-membership gate" |
| F7 swap viability | positive control on the rehearsal fork |
| Funds last; evidence fields; keystore; one block | the transaction table; "Read-back and record"; "Key handling" |

## Limits known in advance

- A 1-of-1 Safe owned by a throwaway key is a demonstration setup, not a recommendation.
- No endpoint authentication (see "Network identity").
- Front-running the factory calls: a third party creating the predicted Safe first gets a Safe
  with the same owner and setup; the checks after transactions 1 and 2 read the facts either way.
- `scopeTarget` and `scopeFunction` leave no state Bursar reads back in #9; their evidence is the
  event log. Reading the stored role is #10.
- The record states what was deployed and read at given blocks. It is not a configuration match
  and not an overall role verification.
- Real funds, small amounts. Bursar does not protect against trading losses.

## Result (9.3 to 9.6, 6 December)

Broadcast by the builder (eleven transactions, blocks 66,821,880 to 66,822,252, all status 1);
read-back passed at block 66,822,252; `--verify` repeated from a separate Claude Code session
through Alchemy and passed (`docs/deployments/base-mainnet-verify.txt`); public inspection
"matches preset" at block 66,825,720 (9.7). Criteria mapped to evidence in
[`docs/deployments/base-mainnet.md`](../deployments/base-mainnet.md). No swap on Base mainnet.
