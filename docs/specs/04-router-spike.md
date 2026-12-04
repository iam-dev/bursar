# Spec: #4 Spike, Uniswap router versus Roles conditions

[Issue #4](https://github.com/iam-dev/bursar/issues/4) ·
[Notion task](https://app.notion.com/p/4231bb1b70ea81e89d7adea73f5db322) · Execution order 8 · P0 ·
Phase 1 "Prove it" · Branch `task/4-router-spike`.

Written 4 December 2026. **Approved by the builder on 4 December with ten amendments**; implemented the same day, results in [docs/spikes/04-router-spike.md](../spikes/04-router-spike.md) (ChatGPT
review forwarded by the builder), all applied below. Push permission: `task/4-router-spike` only;
no merge to main, no broadcast transaction, no scope change without the builder.

## Problem

Bursar's whole claim rests on one assumption: that a Zodiac Roles v2.1.1 condition can restrict an
agent to one exact Uniswap swap from a Safe and nothing else. The swap details sit inside the
Universal Router's packed `commands` and nested `inputs`, so this is the hardest condition in the
project. If it cannot be expressed, the preset (#7), the controls (#6), the inspector (#10) and the
demo all change. It has to be proven on real deployed contracts before anything else is built.

## Goals

1. A WETH → USDC swap by the agent, through its role, succeeds on a pinned Base mainnet fork.
2. From an identical starting state, the same call with the recipient changed is rejected by Roles
   with the exact expected `ConditionViolation`, and no funds or allowance are consumed.
3. Everything runs against the contracts already deployed on Base, identified by runtime codehash,
   so the result transfers to the live demo.
4. A go / fallback recommendation on the router by the 15:00 checkpoint; the builder decides.

## Non-goals

- The full set of negative controls: #6. Revert decoding as a reusable library and simulation: #5.
- The reusable, documented preset and the reverse direction (USDC → WETH): #7. The 4.4 builder is an
  **experimental preset (test fixture)**, not the product preset.
- Cumulative-allowance fuzzing (#8), revocation (#13), any front end or agent loop.
- Any broadcast transaction. Everything runs on a local fork.

## Limits of what this spike shows

A passing spike shows **feasibility** of the enforcement path. It is not a configuration match, not
execution-test evidence for the full control set, and never an overall "verified bounded role"
(CLAUDE.md, three separate results). It does not show Bursar's differentiation; that is the
inspector and the evidence classification in later tasks.

## Decided inputs

| Item | Value (Base, chain 8453) |
| --- | --- |
| Roles v2.1.1 mastercopy | `0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5` |
| Zodiac ModuleProxyFactory | `0x000000000000aDdB49795b0f9bA5BC298cDda236` |
| Safe 1.4.1 SafeL2 singleton / SafeProxyFactory | `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762` / `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` |
| Safe 1.4.1 CompatibilityFallbackHandler | `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` |
| Universal Router 2.1.2 | `0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| WETH / USDC | `0x4200000000000000000000000000000000000006` / `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Uniswap v3 factory | `0x33128a8fC17869897dcE68Ed026d694621f6FDfD` |
| Pool WETH/USDC 0.05% (from the factory) | `0xd0b53D9277642d899DF5C87A3966A349A798F224` |

All had deployed code on Base when checked on 4 Dec (`cast codesize`). 4.2 pins their identity.

### Recorded identities (4.2, block 65,890,000)

| Contract | Runtime codehash | Verified source |
| --- | --- | --- |
| Roles v2.1.1 mastercopy | `0x471d8b3b419f1eb955230c0326c8812176df49bf3c7b414a563fda5a3c6c10b6` | [Basescan](https://basescan.org/address/0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5#code) |
| Universal Router 2.1.2 | `0x816c75fe7f6ccf8fe8b14825091e8dff301fe7ffd4b962f89b2981a747facc08` | [Basescan](https://basescan.org/address/0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40#code) |
| ModuleProxyFactory | `0x01623cbcf010a1c326230f1b2d5f48a66b440232ee49096102bc84967dc5f21e` | [Basescan](https://basescan.org/address/0x000000000000aDdB49795b0f9bA5BC298cDda236#code) |
| Safe 1.4.1 SafeL2 | `0xb1f926978a0f44a2c0ec8fe822418ae969bd8c3f18d61e5103100339894f81ff` | [Basescan](https://basescan.org/address/0x29fcB43b46531BcA003ddC8FCB67FFE91900C762#code) |
| SafeProxyFactory 1.4.1 | `0x50c3cdc4074750a7a974204a716c999edd37482f907608d960b2b025ee0b3317` | [Basescan](https://basescan.org/address/0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67#code) |
| Permit2 | `0xa67739abc3ede9dbdc0491636c67d6a14ac07fab9030c3f509b1eb7b11dff8ed` | [Basescan](https://basescan.org/address/0x000000000022D473030F116dDEE9F6B43aC78BA3#code) |

The codehashes pin *what is deployed*; the test fails if any of it changes. That they are the
*intended versions* rests on the verified sources above, which Claude Code could not open from the
cloud session: **builder cross-check on Basescan** (contract name and version for Roles and the
router). Pool at that block: token0 WETH, token1 USDC, fee 500, returned by the v3 factory.

### Condition (one branch, experimental preset)

Target = router; selector `execute(bytes,bytes[],uint256)` (`0x3593564c`); ExecutionOptions
`None` (no ETH value, no delegatecall). Tree:

- `Calldata` Matches
  - `commands` Dynamic EqualTo `0x00` (V3_SWAP_EXACT_IN, no allow-revert flag)
  - `inputs` Array Matches with **exactly one** child (Matches fails on any other element count)
    - `AbiEncoded` Matches
      - recipient Static **EqualToAvatar** (full 32-byte word; rejects `address(1)`, `address(2)`, dirty high bits)
      - amountIn Static **WithinAllowance** (key `WETH`)
      - amountOutMin Static **GreaterThan 0** (decided: no "unconstrained" option)
      - path Dynamic **EqualTo** `WETH ‖ 000500 ‖ USDC` (fixes pair, fee tier, single hop)
      - payerIsUser Static **EqualTo** true
      - minHopPriceX36 Array Matches with exactly one child: Static **GreaterThan** (owner floor − 1)
  - `deadline` Static Pass

Price floor: the router reverts when `amountOut × 1e36 / amountIn < minHopPriceX36`. For WETH (18)
→ USDC (6), F = P × 10^24 for a minimum of P USDC per WETH (e.g. P = 2,500 gives 2.5 × 10^27).
Computed with integers only. `GreaterThan` is strict, so the condition value is F − 1 to allow
exactly F. The spike sets P well below the pinned-block price, so the floor does not bind the
positive control; floor violations are tested in #6.

### Nested-calldata review (amendment 3)

The Zodiac docs warn that Roles v2 does not keep nested `AbiEncoded` offsets inside the declared
`bytes` boundary. Checked against the source on 4 Dec:

- **Roles v2.1.1** (`Decoder.sol`): an `AbiEncoded` block starts right after the length word; child
  offsets are taken relative to that start and are only bounded by the total calldata length.
- **Universal Router** (`Dispatcher.sol`, V3_SWAP_EXACT_IN): reads recipient, amountIn,
  amountOutMin and payerIsUser at the same fixed head positions, and path and minHopPriceX36 through
  the same relative offsets. Its `toBytes` / `toLengthOffset` revert `SliceOutOfBounds` when a
  dynamic field points outside `inputs[0]`.

Both read the same bytes for every field. Where Roles could follow an offset outside `inputs[0]`,
the router reverts instead of swapping, so the divergence ends in a failed call, not an
unauthorized swap. **No incompatibility found that blocks the spike.** Malformed nested encodings
(out-of-bounds offsets, inconsistent lengths, overlapping fields) stay explicit acceptance tests in
#6. To be re-checked against the **deployed** router bytecode's verified source in 4.2.

## Subtasks

Every subtask ends with at least one commit of its own, message prefixed `#4.N`, and has a command
that proves it. All tests start from the same pinned fork block.

| # | Subtask | Done when | Verify with |
| --- | --- | --- | --- |
| 4.1 | **Foundry scaffold.** `foundry.toml` (solc pinned), `forge-std` pinned to a tag, `test/` layout, `src/config/BaseAddresses.sol`; fork block pinned in one constant | builds; fork test reads chain ID 8453 | `forge build && forge test --match-contract Scaffold` |
| 4.2 | **Verify deployed contracts.** Assert chain ID 8453; code at every address; runtime codehashes of the Roles mastercopy and router recorded and asserted; pool `token0`, `token1`, `fee` equal WETH, USDC, 500 and the factory returns that pool; verified-source links recorded | test passes; hashes and links written in this spec | `forge test --match-contract DeployedContracts` |
| 4.3 | **Fixture: Safe + Roles.** 1-of-1 Safe (owner key ≠ agent key) and a Roles proxy from the mastercopy | asserts: proxy implementation = mastercopy; Roles owner = avatar = target = Safe; module enabled on the Safe; owner ≠ agent | `forge test --match-contract Fixture` |
| 4.4 | **Experimental preset builder.** Library returning the flat condition array above | unit test asserts every node (parent, type, operator, compValue); Roles' own integrity check accepts it on the fork | `forge test --match-contract PresetBuilder` |
| 4.5 | **Apply preset.** Through the Safe, the owner sets: WETH approve Permit2 = swap budget (not unlimited); Permit2 approve router, amount = budget, expiry = fork time + 1 day; allowance balance 0.05 WETH, maxRefill 0 (stored as uint128 max, "no cap"), refill 0, period 0 (one-off), timestamp 0 (stored as the block time); role assigned to the agent; target scoped; function scoped | test reads back onchain state: role membership, allowance struct, ERC-20 and Permit2 allowances | `forge test --match-contract ApplyPreset` |
| 4.6 | **Positive control.** Agent calls `execTransactionWithRole` (shouldRevert true): 0.01 WETH, amountOutMin > 0, floor P below market | Safe WETH −0.01; Safe USDC up by ≥ amountOutMin; realised price ≥ floor; allowance −0.01 WETH; agent holds nothing | `forge test --match-test test_positiveControl` |
| 4.7 | **First negative control.** Fresh identical state (own `setUp`, nothing from 4.6); same call with recipient = agent | reverts with `ConditionViolation(ParameterNotAllowed, info)` (info asserted); Safe WETH, USDC and allowance unchanged | `forge test --match-test test_negative_recipient` |
| 4.8 | **Record.** `docs/spikes/04-router-spike.md`: block, hashes, gas, test output, reproduction command, limits, router recommendation; acceptance-test traceability updated; AI-use row; Notion and #4 updated; PR opened | PR open for **builder review**; the builder merges and closes, not Claude Code | links present in the PR |
| 4.9 | **Merge readiness** (added after the builder's implementation review). Merge `main` into the task branch keeping the subtask commits; verify the solc checksum; record the official address sources; rerun from clean; record decision and carried-over items | branch not behind `main`; 24 tests pass twice from clean; evidence recorded in the spike results | `forge clean && forge test` |

**Checkpoint, Fri 4 Dec 15:00 Amsterdam.** If 4.6 is not passing, stop iterating on the Universal
Router and bring the builder a written fallback note. The switch to SwapRouter02
`exactInputSingle` is the builder's decision, recorded in `docs/decisions.md`. The fallback must
keep an equivalent policy, with its differences stated: price bound via `sqrtPriceLimitX96`
(GreaterThan the floor for zeroForOne; nonzero), partial fill instead of revert when the limit is
hit, allowance charged for the full requested amountIn, direct ERC-20 approval of SwapRouter02
instead of Permit2, and different balance assertions. If neither route works, record "general
judging only" there, again as the builder's decision.

Reproduce:

```bash
forge test --fork-url $BASE_RPC_URL -vv
```

## Acceptance-test traceability (the 20 Notion criteria)

The Notion list "Phase 1 security gate" mixes the Phase 1 gate with final project acceptance. This
table separates them. **Phase 1 gate** = what CLAUDE.md requires before Phase 2 ("a valid swap
succeeds and the attacks revert for the right reasons"). No scope added; each criterion already
exists in Notion.

| # | Criterion | Issue | Gate |
| --- | --- | --- | --- |
| 1 | Deployed Roles version (v2.1.1) and bytecode verified | #4 (4.2) ✓ codehash pinned (`DeployedContracts`); release name: builder Basescan check | Phase 1 |
| 2 | One authorized swap succeeds | #4 (4.6) ✓ `test_positiveControl` | Phase 1 |
| 3 | Unauthorized recipient rejected | #4 (4.7) ✓ `test_negative_recipient` | Phase 1 |
| 4 | Unauthorized token or fee tier rejected | #6 | Phase 1 |
| 5 | Extra commands or allow-revert flag rejected | #6 | Phase 1 |
| 6 | Incorrect payer (payerIsUser false) rejected | #6 | Phase 1 |
| 7 | Swap above the allowance rejected | #6 | Phase 1 |
| 8 | Cumulative spending above the allowance rejected | #8 | Final |
| 9 | Allowance unchanged after a reverted swap | #8 | Final |
| 10 | Empty minHopPriceX36 or price below floor rejected | #6 | Phase 1 |
| 11 | Unauthorized ERC-20 and Permit2 approvals rejected | #6 | Phase 1 |
| 12 | Unauthorized ETH transfers and delegatecalls rejected | #6 | Phase 1 |
| 13 | Malformed and unexpected ABI encodings rejected (incl. nested offsets) | #6 | Phase 1 |
| 14 | Owner can revoke the agent's permissions | #13 | Final |
| 15 | Valid path with another pair's allowance key or weaker floor rejected | #7 | Final (needs two branches) |
| 16 | Price-floor encoding both directions, different decimals | #7 | Final |
| 17 | Router rejects execution below a correctly supplied floor | #6 | Phase 1 |
| 18 | Empty and oversized inputs and minHopPriceX36 arrays rejected | #6 | Phase 1 |
| 19 | CONTRACT_BALANCE sentinel and recipients address(1), address(2) rejected | #6 | Phase 1 |
| 20 | Fallback only: sqrtPriceLimitX96 bound, 0 rejected | #6, only if the fallback is chosen | Phase 1 (conditional) |

Revert decoding for every rejection (#5) is part of the Phase 1 gate: a rejection only counts with
its reason established.

## Success measures

- 4.6 and 4.7 pass from a clean checkout with one command, twice in a row.
- By the 19:00 feedback session: a passing positive control and one decoded rejection to show, and
  #5 / #6 started.

## Open questions

- Pinned fork block: set in 4.1.
- Swap amount: 0.01 WETH; floor P chosen in 4.6 from the pinned-block pool price, well below it.

## Timeline (Fri 4 Dec, Amsterdam)

12:15 spec amended · 13:00 4.1 to 4.3 · 15:00 4.4 to 4.7 (checkpoint) · then 4.8 and on to #5/#6
before the 19:00 feedback session.
