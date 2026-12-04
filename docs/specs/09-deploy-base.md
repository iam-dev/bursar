# #9 Deploy the supported Safe and Roles configuration (spec)

Fri 4 December 2026, about 23:59, drafted by Claude Code. **Status: draft, awaiting the builder's
approval and five decisions (section "Decisions for the builder").** Issue:
[#9](https://github.com/iam-dev/bursar/issues/9). Branch: `task/9-deploy` (push needs the
builder's permission).

**Goal:** one demo Safe on Base mainnet with a Roles v2.1.1 module and the #7 preset applied,
deployed reproducibly, with every address, transaction hash and check recorded, so that #10 has a
real role to inspect.

**Nothing in this spec authorises a broadcast.** A public-chain transaction is sent only after
the builder's explicit go-ahead in the session, given after reading the dry-run output (9.2).

## "Done when" (Notion, issue #9)

> Demo Safe live on the accepted network with the preset applied and addresses recorded.

Additional criteria on the issue (3 and 4 December): transaction hashes, contract versions and
reproducible instructions recorded; the five preconditions of the preset checked and recorded
before the owner calls (fresh role key, allowance key not shared, agent without other authority,
agent is an externally owned account, module wiring); the six owner calls applied in the order of
`ownerCalls`, membership last; an unexpected existing grant stops the deployment.

## Not in scope

- The inspector (#10), the interface, the agent loop, revocation (#13).
- Any change to the preset or to `src/presets/`. The deployed parameters are `demoParams()`
  unchanged, so the inspector compares against the documented demonstration values.
- A second network. Base Sepolia does not have the same Roles, router and pool addresses the
  preset names; the rehearsal is a fork of Base mainnet instead (9.2).
- Contract verification on Basescan: Bursar deploys no contract of its own. The Safe and the Roles
  module are proxies of already deployed singletons, created through their factories.
- Periodic allowances and a second role (tested in #8, not supported).

## What is deployed

| Step | Transaction | Sender |
| --- | --- | --- |
| 1 | `SafeProxyFactory.createProxyWithNonce` (Safe 1.4.1 L2 singleton, one owner, threshold 1) | owner key |
| 2 | `ModuleProxyFactory.deployModule` (Roles v2.1.1 mastercopy; owner = avatar = target = the Safe) | owner key |
| 3 | Safe: `enableModule(roles)` | owner key, as Safe transaction |
| 4 to 9 | Safe: the six `ownerCalls(demoParams(), roles, agent, expiry)` in order (ERC-20 approval to Permit2, Permit2 approval to the router, `setAllowance`, `scopeTarget`, `scopeFunction`, `assignRoles` last) | owner key, as Safe transactions |
| 10, 11 | wrap ETH and transfer WETH to the Safe (demo funds) | owner key |

Addresses of the singletons, factories, router, Permit2 and tokens are the constants in
`src/config/BaseAddresses.sol`, already used by every fork test. Parameters: role key
`keccak256("bursar.spike4.agent")`, allowance key `keccak256("bursar.spike4.WETH")`, WETH to USDC,
fee 500, floor 1,000 USDC per WETH, budget 0.05 WETH, one-off allowance, Permit2 expiry 30 days
after deployment. Eleven transactions from one throwaway key; no batching, so each step has its
own hash and can be checked on its own.

## Approach

Two options were considered for who sends the transactions.

- **A (recommended): the builder runs the script on their own machine.** The keys stay in the
  builder's local `.env`. This cloud session has no keys (none of `OWNER_PRIVATE_KEY`,
  `AGENT_PRIVATE_KEY`, `BASE_RPC_URL` is set here) and its environment variables are stored in
  plain text, so a private key does not belong in it. Claude Code writes the script, the fork
  tests and the rehearsal; the builder runs one command and pastes the output file back.
- **B: keys as environment variables of the cloud session.** Fewer steps for the builder, but a
  funded key in a cloud environment's settings. Not recommended; only on the builder's decision.

Design, for either option:

- `script/DeployBase.s.sol`: `plan()` (no broadcast: computes the Safe and module addresses, runs
  the pre-checks, prints every call) and `run()` (pre-checks, the eleven transactions, post-checks,
  writes the record). `script/DeployFixture.s.sol` and the simulator are not edited.
- `script/deploy-base.sh`: the only supported way to start it. Modes `--rehearse` (local anvil
  fork of Base at the latest block, same script, same addresses, impersonated owner: no key
  needed), `--plan` (read-only against Base) and `--broadcast` (asks the operator to type the
  predicted Safe address before sending; refuses if the chain is not 8453, if a pre-check fails
  or if the owner's balance does not cover funds plus gas).
- **Pre-checks (stop on any failure, change nothing):** chain ID 8453; code present at every
  constant address; Roles mastercopy code hash equals the one the fork tests ran against
  (recorded); predicted Safe and module addresses have no code (so the module, role key and
  allowance key are new: no earlier grant, member or allowance can exist on it); the agent address
  has no code, differs from the owner and is not the zero address; pool price at the current block
  is above the 1,000 USDC floor (otherwise the positive control could not execute).
- **Post-checks, read at one stated block:** Safe owners = [owner], threshold 1, modules =
  [roles]; module owner, avatar and target = the Safe; module is a proxy of the mastercopy;
  `allowances(key)` equals the literal record; both approvals equal the budget with the expected
  expiry; the agent is not a Safe owner and not an enabled module; the transactions' logs contain
  exactly the five Roles events of #7 (`PresetLiterals`), which is the "granted" evidence.
- **Record:** `deployments/base-mainnet.json` (addresses, keys, parameters, the eleven hashes and
  blocks, the block of the post-checks, mastercopy code hash, tool versions, commit) and
  `docs/deployments/base-mainnet.md` (the same in words, with the reproduce instructions).

The post-checks are deployment acceptance for #9. They are **not** the inspector and give no
"matches preset" result: that is #10, which reads the role without trusting this record.

## Decisions for the builder

1. **Who broadcasts:** option A (recommended) or B.
2. **Addresses:** the owner address and the agent address (addresses only, never keys). Both
   throwaway, as CLAUDE.md requires. The agent needs a little ETH for gas later (#12, #14), not
   for #9.
3. **Demo funds in the Safe:** how much WETH. Recommended 0.03 WETH: enough for the positive
   control and the agent's swap at 0.01 WETH each with one spare; below the 0.05 budget, which is
   fine (the budget is a limit, not a balance). Real funds: the builder's amount decides.
4. **Parameters unchanged:** confirm `demoParams()` as is, including the role-key name
   "bursar.spike4.agent" and the 1,000 USDC floor. Changing any of them is a change under
   `src/presets/` and to the #7 literals, which this spec does not propose.
5. **Permit2 expiry:** 30 days after deployment (recommended; covers judging), or another period.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 9.0 | Spec and decisions | this file approved; the five decisions recorded in `docs/decisions.md` | builder approval in the session |
| 9.1 | Script and fork tests | `script/DeployBase.s.sol`, `script/deploy-base.sh`; `test/DeployBase.t.sol` runs the same steps on the pinned fork and asserts the post-checks against the #7 literals, the five Roles logs, a positive control swap through the deployed role, and that each pre-check stops the run (code at the predicted address, agent with code, agent = owner, floor above the pool price) | `forge test --match-contract DeployBaseTest -vv` |
| 9.2 | Rehearsal | `script/deploy-base.sh --rehearse` with the builder's two addresses on a fork of Base at the latest block: all checks pass; the plan (addresses, calls, estimated gas and cost) saved as `docs/deployments/base-mainnet-rehearsal.txt` | the command; the builder reads the file |
| 9.3 | Broadcast | **only after the builder's explicit go-ahead in the session.** Eleven transactions confirmed; the script's post-checks pass | `script/deploy-base.sh --broadcast`, run by the builder (option A) |
| 9.4 | Record and independent read-back | `deployments/base-mainnet.json` and `docs/deployments/base-mainnet.md` committed; `script/deploy-base.sh --verify` repeats the post-checks from the record through a read-only RPC at a stated block, from this session | the command, block number shown |
| 9.5 | `FEEDBACK.md` | the lines "no public-chain deployment yet" updated to name the deployment and its record; no other change (maintenance rule) | `script/check-feedback.sh` |
| 9.6 | Result and mirroring | result in `docs/deployments/base-mainnet.md` maps the "done when" and each criterion to its evidence; `.env.example` comment for `NEXT_PUBLIC_DEMO_SAFE_ADDRESS`; `AI-USE.md`; checklist on issue #9 and the Notion task; full suite, simulator and signed controls unchanged; pull request | `forge fmt --check && forge clean && forge test` |

## Review focus

1. **A partly completed deployment** (a transaction fails or the machine stops after step 5). The
   script must be resumable or must refuse cleanly: `run()` detects an existing Safe at the
   predicted address and continues only from a state it recognises; otherwise it stops. Tested in 9.1.
2. **Wrong chain or wrong RPC.** Chain ID is checked, and the code hash of the mastercopy, so a
   fork or another chain with the same ID is at least detected by `--broadcast` asking for the
   typed address.
3. **Front-running the factory calls.** The Safe address depends on the initializer and salt; a
   third party creating it first gets a Safe with the same owner. The module address likewise.
   The post-checks would still pass or fail on facts; recorded as a limit.
4. **Key handling.** The script reads the owner key from the environment through forge's
   `--private-key`/env mechanism and never prints it; the record contains addresses only.
5. **Market moves between rehearsal and broadcast.** The floor check is repeated at broadcast.

## Limits known in advance

- A 1-of-1 Safe owned by a throwaway key is a demonstration setup, not a recommendation.
- The record states what was deployed and read at given blocks. It is not a configuration match
  and not an overall role verification.
- Real funds, small amounts. Bursar does not protect against trading losses.
