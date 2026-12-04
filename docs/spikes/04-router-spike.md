# Spike #4 result: Uniswap router versus Roles conditions

Fri 4 December 2026, Claude Code, branch `task/4-router-spike`. Spec:
[docs/specs/04-router-spike.md](../specs/04-router-spike.md).

## Outcome

**Builder decision (4 Dec, after the implementation review): keep Universal Router 2.1.2 on Base;
SwapRouter02 is not needed.** Recorded in [docs/decisions.md](../decisions.md).

**The primary route works.** A Zodiac Roles v2.1.1 condition restricts the agent to one single-hop
WETH → USDC exact-in swap through Universal Router 2.1.2 on Base, and a swap that differs only in
the recipient is rejected by Roles. **Recommendation: keep Universal Router 2.1.2; the SwapRouter02
fallback is not needed.** The 15:00 checkpoint was met at about 12:15. Keeping or changing the
router stays the builder's call.

| Control | Result at block 65,890,000 |
| --- | --- |
| Positive (4.6) | Succeeded: 0.01 WETH → **15.485820 USDC** to the Safe; allowance 0.05 → 0.04 WETH; realised price above the 1,000 USDC/WETH floor; agent holds nothing |
| Negative, recipient = agent (4.7) | Rejected by Roles before the router ran: `ConditionViolation(ParameterNotAllowed, 0x0)`; Safe balances and allowance unchanged |

Gas (forge, fork): positive-control test 305,411; negative-control test 144,129.

## Reproduce

```bash
git checkout task/4-router-spike
git submodule update --init
export BASE_RPC_URL=<Base mainnet RPC URL>
forge test -vv
```

24 tests in 7 suites; passed twice in a row from `forge clean` on 4 Dec. Compiler solc 0.8.28,
forge-std v1.9.7, fork block 65,890,000.

| Subtask | Test |
| --- | --- |
| 4.1 | `test/Scaffold.t.sol` |
| 4.2 | `test/DeployedContracts.t.sol` (chain id, code, codehashes, pool) |
| 4.3 | `test/Fixture.t.sol` (Safe 1-of-1, Roles proxy → v2.1.1 mastercopy, owner = avatar = target = Safe, module enabled) |
| 4.4 | `test/PresetBuilder.t.sol` (every condition node; Roles accepts the tree) |
| 4.5 | `test/ApplyPreset.t.sol` (allowance, ERC-20 and Permit2 approvals, membership and scoping by behaviour) |
| 4.6 | `test/PositiveControl.t.sol` |
| 4.7 | `test/NegativeRecipient.t.sol` |

Implementation: [`src/presets/ExperimentalWethUsdcPreset.sol`](../../src/presets/ExperimentalWethUsdcPreset.sol)
(condition tree), [`test/utils/SpikeFixture.sol`](../../test/utils/SpikeFixture.sol) (owner applies it),
[`src/config/BaseAddresses.sol`](../../src/config/BaseAddresses.sol).

## Evidence for review (4.9, after the implementation review)

| Item | Value |
| --- | --- |
| Tested commit | `e915ded` (task branch after merging `main`; Solidity code unchanged since `3528410`) |
| Result | 24 passed, 0 failed, 7 suites; twice from `forge clean` |
| Output | [04-router-spike-testrun.txt](04-router-spike-testrun.txt) (RPC URL removed) |
| Foundry | forge 1.5.1-stable |
| Compiler | solc 0.8.28+commit.7893614a, SHA-256 `9a0fb7e0db2c0641dbae1c5cc645dc686820c83af516226abb1c0a2f76636f25`, equal to the official [solc-bin list](https://github.com/ethereum/solc-bin/blob/gh-pages/linux-amd64/list.json) entry |
| Fork block | 65,890,000 |

**Addresses against official records** (read by Claude Code on 4 Dec from the projects' own
repositories):

- Roles v2.1.1 `0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5`: listed for Base in the
  [Roles v2 README](https://github.com/zodiaceco/zodiac-modifier-roles-v2#deployments) and named as
  the 2.1.1 fix in its `SECURITY_NOTICES.md`.
- Universal Router 2.1.2 `0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40`: `UniversalRouterV2_1_2` in
  Uniswap's [`deploy-addresses/base.json`](https://github.com/Uniswap/universal-router/blob/main/deploy-addresses/base.json).

This confirms the **published release addresses**. It is not an independent bytecode-to-source
verification: Basescan's verified source was not opened, and the deployed bytecode was not compared
with a local compilation. The tests pin the runtime codehashes, so any change is detected.

## Carried into later tasks (from the implementation review)

- **#6:** nested-calldata compatibility and malformed encodings (offsets, lengths, overlapping
  fields, extra commands, allow-revert flag, recipient aliases, CONTRACT_BALANCE sentinel, path,
  payer, price floor) are mandatory **Phase 1** criteria. Source review alone is not enough.
- **#6 and #8:** isolate Roles allowance enforcement from the ERC-20 and Permit2 caps. Fixtures for
  allowance tests give approvals large enough for the attempted swap and keep the restrictive Roles
  allowance, then assert `AllowanceExceeded` and unchanged state. The demo preset keeps its caps.
- **#5:** keep Roles permission rejections apart from downstream execution failures. An
  unexplained revert is never an expected rejection. For criterion 17, show that the router's
  price-floor check caused the revert.

## Findings

1. **Dynamic `EqualTo` values are passed as `abi.encode(value)`.** Roles v2.1.1's Packer strips the
   offset word itself. Stripping it beforehand made the positive control fail with
   `ParameterNotAllowed`; fixed in the 4.4 builder (commit `b0063e0`). #7 must keep this.
2. **`ParameterNotAllowed` carries no parameter index** (`info` = 0). The rejection in 4.7 is
   attributed to the recipient *differentially*: the calldata is identical to the passing positive
   control except for that one field, from the same starting state. #5/#6 should keep this
   pattern (one changed field per negative control), or the cause is not established and the
   result is "inconclusive".
3. **`setAllowance` normalises inputs:** `maxRefill` 0 is stored as `type(uint128).max` ("no cap")
   and `timestamp` 0 as the current block time. With `refill` 0 and `period` 0 the balance is never
   topped up. The inspector (#10) must compare against these stored values, not the inputs.
4. **A caller that is not an enabled module** is rejected by the zodiac Modifier with
   `NotAuthorized(address)` before any role check, not with `NoMembership`. Relevant to decoding (#5).
5. **Nested calldata:** Roles and the router read every swap field from the same positions; the
   router reverts on out-of-bounds dynamic fields (review in the spec). Not exercised beyond the
   valid case here; malformed encodings are #6 criterion 13.

## Limits

This shows that the enforcement path is feasible. It is not a configuration match, not the full
execution-test evidence, and not an overall "verified bounded role". One pair and direction only;
an experimental preset; one negative control. Contract identity is pinned by codehash; that the
code is the intended release rests on the verified sources (builder cross-check on Basescan).
Nothing was broadcast; everything ran on a local fork.
