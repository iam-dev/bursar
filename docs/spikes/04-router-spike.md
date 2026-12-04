# Spike #4 result: Uniswap router versus Roles conditions

Fri 4 December 2026, Claude Code, branch `task/4-router-spike`. Spec:
[docs/specs/04-router-spike.md](../specs/04-router-spike.md).

## Outcome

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
