# Preset: Uniswap v3 single-hop swap, owner-held approvals

The one role configuration Bursar supports. Implemented in
[`src/presets/UniswapV3SingleHopPreset.sol`](../../src/presets/UniswapV3SingleHopPreset.sol),
task [#7](https://github.com/iam-dev/bursar/issues/7). Stack: Safe 1.4.1, Zodiac Roles v2.1.1
(mastercopy `0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5`), Uniswap Universal Router 2.1.2
(`0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40`), Permit2, on Base.

This document describes a configuration and the fork-test evidence for it at Base block
65,890,000. It is not a configuration match on a deployed role and not an overall role
verification. Bursar does not certify wallet security or protect against trading losses.

## What the role may do

An agent holding the role may ask the Safe to make **one kind of call**: a Uniswap v3 swap of the
input token for the output token on one fee tier, through the Universal Router, where

- the Safe pays the input and the Safe receives the output,
- the total input stays within an allowance the owner set,
- each swap states a price floor at or above the one the owner set.

Through this role, and given the preconditions below, nothing else: no other contract, no other
router function, no second command in the same call, no ETH value, no delegatecall. In the tests
the agent could not create or widen token approvals through the role; the Safe's owner makes them.
This describes one role. It says nothing about other roles, modules or owners of the same Safe.

## Parameters

| Parameter | Meaning | Demonstration value |
| --- | --- | --- |
| `roleKey` | Roles role key | `keccak256("bursar.spike4.agent")` = `0x00d7c28159fd9d908e1fc5dad5fa4839d2ac49e63dae89e3de6705cbfd680c3b` |
| `allowanceKey` | Roles allowance key for the input token | `keccak256("bursar.spike4.WETH")` = `0x552632486cdfaf4df7bbc5266cd8a4d040a153a197fd6badd1e1e7bab7e63cc5` |
| `tokenIn` | authorized input token | WETH `0x4200000000000000000000000000000000000006` |
| `fee` | pool fee tier | 500 (0.05%) |
| `tokenOut` | output token | USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| `floorX36` | owner price floor, see below | `1_000e24` (1,000 USDC per WETH) |
| `budget` | authorized input: the allowance balance, and the amount of both approvals | 0.05 WETH |

`validate` rejects a zero role key or allowance key, a zero floor or budget, a zero or repeated
token and a zero fee. It does not check that the tokens or the pool exist, or that the floor is a
sensible price.

**Floor formula.** `floorX36` is the minimum amount of output-token base units per input-token base
unit, multiplied by 10^36. For a minimum of P whole output tokens per whole input token:

`floorX36 = P × 10^(36 + decimalsOut − decimalsIn)`

WETH (18 decimals) to USDC (6): `P × 10^24`, so 1,000 USDC per WETH is `1_000e24`. The library
stores the number as given and never rescales it. A wrong exponent gives a floor that restricts
almost nothing or blocks every swap.

## Condition tree

The conditions on `execute(bytes commands, bytes[] inputs, uint256 deadline)`, selector
`0x3593564c`, as passed to `scopeFunction` with execution options `None` (no value, no
delegatecall). Flat, breadth-first.

| # | Parent | Type | Operator | Compared with | Restricts |
| --- | --- | --- | --- | --- | --- |
| 0 | 0 | Calldata | Matches | | the three arguments |
| 1 | 0 | Dynamic | EqualTo | `0x00` | one command, V3_SWAP_EXACT_IN, no allow-revert flag |
| 2 | 0 | Array | Matches | | exactly one input |
| 3 | 0 | Static | Pass | | deadline (not restricted) |
| 4 | 2 | AbiEncoded | Matches | | the swap input's six fields |
| 5 | 4 | Static | EqualToAvatar | | recipient is the Safe |
| 6 | 4 | Static | WithinAllowance | `allowanceKey` | input amount within the allowance |
| 7 | 4 | Static | GreaterThan | 0 | minimum output above zero |
| 8 | 4 | Dynamic | EqualTo | `tokenIn ‖ fee ‖ tokenOut` | pair, fee tier, single hop |
| 9 | 4 | Static | EqualTo | `true` | the Safe is the payer |
| 10 | 4 | Array | Matches | | exactly one per-hop floor |
| 11 | 10 | Static | GreaterThan | `floorX36 − 1` | per-hop floor at or above the owner floor |

Dynamic `EqualTo` values are passed as plain `abi.encode(value)`; Roles strips the offset word
itself (spike #4, finding 1).

## The owner's six transactions

Returned by `ownerCalls(params, roles, agent, permit2Expiry)`, in this order. Each is made by the
Safe on its owner's signature.

| # | To | Call |
| --- | --- | --- |
| 0 | `tokenIn` | `approve(Permit2, budget)` |
| 1 | Permit2 | `approve(tokenIn, router, budget, permit2Expiry)` |
| 2 | Roles | `setAllowance(allowanceKey, budget, 0, 0, 0, 0)`: one-off, no refill |
| 3 | Roles | `scopeTarget(roleKey, router)` |
| 4 | Roles | `scopeFunction(roleKey, router, 0x3593564c, conditions, None)` |
| 5 | Roles | `assignRoles(agent, [roleKey], [true])` |

Membership is last, so the role is fully scoped before the agent can use it.

### Preconditions for applying it (requirements on #9, checks for #10)

The six calls add; they revoke nothing. They are a supported configuration only when all of the
following hold. The library cannot enforce them: they concern the state of a live Roles module.

1. **Fresh role key.** No earlier grants and no earlier members for `roleKey` on this Roles module.
   A wider grant made earlier survives and the agent can use it
   (`test_preexistingGrantSurvives`).
2. **Allowance key not shared.** No other role or condition refers to `allowanceKey`. Call 2
   overwrites the allowance, which would change what any other permission using it may spend.
3. **Agent without other authority.** The agent holds no other role on this module, is not a Safe
   owner, and is not itself an enabled module of the Safe.
4. **The agent is an externally owned account.** The supported agent has no contract code. The
   signed-relay path has a contract-signature form (ERC-1271) for a member that is a contract;
   it is not tested and not supported. An agent address with code is an unsupported
   configuration: #9 does not deploy one, and #10 reports it as "unknown", not as a match.
5. **Roles module wired to the Safe.** Owner, avatar and target of the Roles module are the Safe,
   the module is enabled on the Safe, and it is a proxy of the v2.1.1 mastercopy.

For the inspector (#10), a violation of any of these is not a note beside a pass: the
configuration match is "permission mismatch" or "unknown", and the role is "not verified". Bursar
reports unexpected grants; it never revokes anything on the owner's behalf.

## Condition-tree fingerprint

`conditionsHash(params) = keccak256(abi.encode(conditions(params)))`

Demonstration parameters:
`0x4574f484ac178d555735b2fa06c0198ada1582e10338b1203ba28f3538cc5eeb`
(pinned by `test/UniswapPreset.t.sol::test_demoFingerprint`, computed there from literal values).

| Covered | Not covered |
| --- | --- |
| allowance key, pair, fee tier, owner floor, and the fixed shape of the tree | role key, router address, function selector, execution options, budget and allowance settings, both approvals, the agent and its membership, any other grant on the role |

It is a fingerprint of one input to one of the six calls. It is not a fingerprint of the
configuration and is not claimed to equal anything Roles stores. A matching fingerprint alone is
never a configuration match (`test_fingerprintCoversTheTreeOnly`: a different budget or role key
gives the same hash).

## Reusing it for another pair

1. Choose `tokenIn`, `tokenOut` and `fee` for an existing Uniswap v3 pool on Base.
2. Compute `floorX36` with the formula above, for the two tokens' decimals.
3. Choose a role key and an allowance key that are unused on the Roles module.
4. Check the five preconditions, then have the Safe execute `ownerCalls(...)` in order.

`test_otherPairChangesOnlyThePathNode` and `test_rolesAcceptsTreeForAnotherPair` show that another
pair changes only node 8 and that Roles accepts the tree. No swap was executed for another pair:
only the WETH to USDC role has execution-test evidence.

## Limits

**Permission bounds are not economic protection.** The role bounds *what* the agent may do and
*how much input* it may spend. It does not make a swap a good trade.

- The owner floor is the only price bound. At block 65,890,000 the control swap realised about
  1,548 USDC per WETH; the demonstration floor of 1,000 is about 35% below that. A swap anywhere
  down to the floor is authorized, whether the cause is the market or the agent itself (for
  example an agent that moves the pool price around its own swap).
- The floor is not slippage protection and does not follow the market. `amountOutMin > 0` adds no
  price bound.
- Arithmetic from the demonstration values, not a tested result: authorized input is 0.05 WETH in
  total, and the floor of 1,000 USDC per WETH applied to all of it is 50 USDC. This is the floor
  the conditions state, not a bound on what a trade can cost.

**Spending and replenishing.**

- The allowance is one-off: no periodic refill. Periodic refill is not part of this preset. What
  a Roles allowance allows over time, including refills, is in
  [allowance-mechanics.md](allowance-mechanics.md) (#8).
- Swaps consume the Roles allowance and both approvals. After the budget is spent, a new allowance
  alone does not restore spending: the swap is allowed by Roles and fails downstream in Permit2
  with `InsufficientAllowance` (`test_refillOnPresetStateNeedsTheApprovalsToo`). Calls 0 to 2, or all six,
  are needed again. Applying all six again resets the allowance to the budget.
- The Permit2 approval has an expiry set by the owner. After it, Roles still allows the swap and
  it fails downstream in Permit2 with `AllowanceExpired`
  (`test_afterPermit2ExpiryTheSwapFailsDownstream`). `ownerCalls` rejects an expiry of zero only;
  a past or short expiry is the owner's responsibility.

**Encodings.**

- Roles does not check the length word of `inputs[0]` or data after the end of the calldata. The
  permitted swap therefore has more than one accepted encoding. `test/PresetCalldataMutation.t.sol`
  sets every 32-byte word of the permitted calldata to fourteen values, appends trailing data,
  and fuzzes one and two words. Every variant was rejected with nothing changed, failed inside
  with nothing changed, or was the bounded swap (the Safe's input within the allowance, output to
  the Safe at or above the floor, nothing else moved). In the fixed sweep: 258 variants, 201
  rejected, 33 failed inside, 24 the bounded swap. This replaces the 7.4r reviewer's scratch
  tests, which were not kept. It is sampled evidence, not a proof about every encoding.
- Calldata of one to three bytes is stopped by Roles with `FunctionSignatureTooShort`, and a
  malformed nested length by a revert without data (#6, C8b). Bursar's classifier returns
  inconclusive for both, not an expected rejection (`test_shortCalldataDoesNotExecute`; #6 C8b).
- A zero input amount is allowed by Roles and fails in the pool.

**Other ways to submit the agent's call.** Roles accepts a call sent by the agent, and also a call
carrying the agent's signature submitted by anyone (the zodiac-core signed-module relay). The
relayed path was tested for the ECDSA form: same membership, permission and allowance checks, one
use per signature (`PresetSignedRelayTest`). The contract-signature form is outside the supported
scope (precondition 4).

**Scope of the evidence.**

- Only WETH as the input token was executed. A `tokenIn` whose `approve` returns no boolean, takes
  a fee on transfer or rebases is outside the supported pair and was not tested.
- One router version, single hop, exact input, one direction per role, Base, a local fork at one
  block. The tests sample inputs by fuzzing next to fixed boundary cases; that is evidence, not a
  proof that no input passes.
- The Roles event signatures come from the published source at commit `6ccfb2c`; their hashes are
  present in the deployed mastercopy and the emitted logs match. The mastercopy was not recompiled
  from source, so source-to-bytecode equivalence is not established.
- Safe owners, other modules of the Safe, other roles and grants made outside the six calls are
  outside this preset's evidence. They are scope-of-claim checks for #10.
