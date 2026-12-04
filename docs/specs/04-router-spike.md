# Spec: #4 Spike, Uniswap router versus Roles conditions

[Issue #4](https://github.com/iam-dev/bursar/issues/4) ·
[Notion task](https://app.notion.com/p/4231bb1b70ea81e89d7adea73f5db322) · Execution order 8 · P0 ·
Phase 1 "Prove it". Written 4 December 2026. Status: **awaiting builder approval**.

## Problem

Bursar's whole claim rests on one assumption: that a Zodiac Roles v2.1.1 condition can restrict an
agent to one exact Uniswap swap from a Safe and nothing else. The swap details sit inside the
Universal Router's packed `commands` and nested `inputs`, so this is the hardest condition in the
project. If it cannot be expressed, the preset (#7), the controls (#6), the inspector (#10) and the
demo all change. It has to be proven on real deployed contracts before anything else is built.

## Goals

1. A WETH → USDC swap by the agent, through its role, succeeds on a pinned Base mainnet fork.
2. The same call with one field changed (recipient) is rejected by Roles with a decoded
   `ConditionViolation`, so the condition demonstrably does work.
3. Everything runs against the contracts already deployed on Base, so the result transfers to the
   live demo.
4. A go / fallback decision on the router is recorded by the checkpoint (below).

## Non-goals

- The full set of negative controls: that is #6.
- Revert-reason decoding as a reusable library and read-only simulation: that is #5.
- More than one pair or direction (USDC → WETH): added in #7.
- Cumulative-allowance fuzzing (#8), revocation (#13), any front end or agent loop.
- Any broadcast transaction. Everything runs on a local fork.

## Users of the result

- **Builder:** knows by the checkpoint whether the primary router works, and has a fixture to build
  #5 to #8 on.
- **Judges (later):** see, in the README, a test that proves the agent's swap passes and a modified
  swap fails, with line links.

## Decided inputs (from the Notion Answers page, 4 Dec)

| Item | Value (Base, chain 8453) |
| --- | --- |
| Roles v2.1.1 mastercopy | `0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5` |
| Zodiac ModuleProxyFactory | `0x000000000000aDdB49795b0f9bA5BC298cDda236` |
| Safe 1.4.1 SafeL2 singleton / SafeProxyFactory | `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762` / `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` |
| Safe 1.4.1 CompatibilityFallbackHandler | `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` |
| Universal Router 2.1.2 | `0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| WETH / USDC | `0x4200000000000000000000000000000000000006` / `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Pool WETH/USDC 0.05% (from the v3 factory) | `0xd0b53D9277642d899DF5C87A3966A349A798F224` |

All of these had deployed code on Base when checked on 4 Dec (Claude Code, `cast codesize`).

Condition (one branch): target = router, selector `execute(bytes,bytes[],uint256)`, ExecutionOptions
None; `commands` EqualTo `0x00`; `inputs` Matches exactly one element, decoded with AbiEncoded:
recipient EqualToAvatar, amountIn WithinAllowance (WETH key), amountOutMin unconstrained or > 0,
path EqualTo `WETH | 500 | USDC`, payerIsUser EqualTo true, minHopPriceX36 exactly one element
GreaterThan the owner floor. Approvals (Safe → Permit2, Permit2 → router) are set by the owner only.

## Subtasks

Every subtask ends with at least one commit of its own, message prefixed `#4.N`. The task runs on
one branch. A subtask is done only when its "done when" holds and the command shown passes.

| # | Subtask | Done when | Acceptance test(s) |
| --- | --- | --- | --- |
| 4.1 | **Foundry scaffold.** `foundry.toml`, `forge-std`, `.gitignore` entries, `test/` layout; one per-chain address file (`src/config/BaseAddresses.sol`) | `forge build` passes; fork alias reads `BASE_RPC_URL`; fork block pinned | none |
| 4.2 | **Verify deployed contracts.** Fork test asserting code exists at every address above and recording the Roles mastercopy codehash at the pinned block | `forge test --match-contract DeployedContracts` passes; codehash written in this spec | #1 Roles v2.1.1 bytecode (codehash recorded; name/version cross-checked on Basescan by the builder) |
| 4.3 | **Fixture: Safe + Roles.** Deploy a 1-of-1 Safe and a Roles proxy (owner = avatar = target = Safe) on the fork; enable the module | Test asserts module enabled and Roles owner is the Safe | none |
| 4.4 | **Preset builder (one branch).** Solidity library that returns the flat condition array for WETH → USDC 0.05% | Unit test asserts the array shape (parents, types, operators, comp values) | none |
| 4.5 | **Apply preset.** Owner (via the Safe) sets approvals, the allowance, assigns the role to the agent, scopes target and function with 4.4's conditions | Test reads the role back (target scoped, function scoped) and the allowance balance | none |
| 4.6 | **Positive control.** Agent calls `execTransactionWithRole` with a valid `execute` | WETH balance of the Safe falls by amountIn, USDC rises by at least amountOutMin, allowance falls by amountIn | #2 one authorized swap succeeds |
| 4.7 | **First negative control.** Same call, recipient = agent | Reverts with Roles `ConditionViolation`, status and parameter decoded and asserted | #3 unauthorized recipient rejected |
| 4.8 | **Record.** Results (block, gas, outcomes) in `docs/spikes/04-router-spike.md`; acceptance tests ticked with test names; AI-use row; Notion and #4 updated; PR opened | PR open, links present | none |

**Checkpoint, Fri 4 Dec 15:00 Amsterdam:** if 4.6 is not passing, stop iterating on the Universal
Router. Check SwapRouter02 `exactInputSingle` against the Uniswap prize text (already shown to
qualify: "any part of the Uniswap stack"), record the switch in `docs/decisions.md`, and redo 4.4 to
4.7 against it. If neither works, record "general judging only" there. The builder makes those calls.

Run everything with:

```bash
forge test --fork-url $BASE_RPC_URL -vv
```

## Success measures

- Leading: 4.6 and 4.7 pass from a clean checkout with one command; same result on a second run.
- By the 19:00 feedback session: a passing positive control and one decoded rejection to show.

## Open questions

- **Builder:** approve this spec, and confirm Claude Code may push the task branch `task/4-router-spike` (cloud sessions push only to their assigned branch unless the builder allows another).
- **Engineering (answered in 4.2):** pinned fork block number.
- **Engineering (answered in 4.6):** the swap amount and floor used: small (0.01 WETH), floor set
  well below the pinned-block price, computed with integer arithmetic.

## Timeline

Now about 11:30 Fri. Target: 4.1 to 4.3 by 13:00, 4.4 to 4.7 by 15:00 (checkpoint), 4.8 before
the 19:00 feedback session.
