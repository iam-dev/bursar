# Uniswap developer feedback: Bursar

ETHGlobal Agentic Markets, December 2026 · "Build with Uniswap" (Classic track) ·
[github.com/iam-dev/bursar](https://github.com/iam-dev/bursar)

## Executive summary

Bursar lets an autonomous agent make one narrowly scoped Uniswap swap from a Safe through a Zodiac
Roles role, and checks what that role actually allows. We integrated Universal Router 2.1.2 and
Permit2 on Base directly and tested the permission preset on a local Base fork.

- **Worked well:** the per-hop price field (`minHopPriceX36`) lets a permission system bound the
  price with one comparison, and router and Permit2 errors are specific enough to attribute each
  failure to its layer.
- **Needs care:** errors may or may not be wrapped in `ExecutionFailed`; the allow-revert flag sits
  in the command byte; the router has several entry points; the permitted swap has more than one
  accepted calldata encoding; and ERC-20 and Permit2 approvals are shared by every policy that uses
  the same owner, token and spender.
- **Suggestions:** machine-readable command schemas, documented error wrapping, reference negative
  tests, an allowance lifecycle example and an agent-oriented example.

Everything below was observed in this repository's tests and records.

## What we built with Uniswap

Bursar checks what an autonomous agent's on-chain permissions actually allow. The agent holds a
Zodiac Roles role on a Safe; the role lets it make exactly one kind of Uniswap swap.

**Implemented:** the permission preset (the Roles configuration for that one swap); execution-test
evidence for it on a local Base fork, with positive and negative controls and decoded, attributed
outcomes; an inspector that reads a deployed role at a stated block and compares it exactly with the
preset ([`inspector/src/inspect.ts`](inspector/src/inspect.ts)); a single-screen interface; and an
MCP server through which an agent can inspect its role and test an action before it acts. The
execution tests ran on a local Base fork. The preset is also deployed on Base mainnet on one demo
Safe (issue #9, [`docs/deployments/base-mainnet.md`](docs/deployments/base-mainnet.md)); that
deployment is configuration evidence only, and no swap was sent on Base mainnet.

- **Router:** Universal Router 2.1.2 on Base
  ([`0xd6145b2D…`](src/config/BaseAddresses.sol#L22)), `execute(bytes,bytes[],uint256)` only,
  one command: `0x00` V3_SWAP_EXACT_IN, single hop.
- **Pair:** WETH to USDC, fee tier 500, recipient the Safe, a per-hop price floor, and a spending
  allowance on the input.
- **Approvals:** ERC-20 approval to Permit2 and the Permit2 allowance to the router are made by the
  Safe's owner, never by the agent ([`ownerCalls`](src/presets/UniswapV3SingleHopPreset.sol#L134)).
- **Preset:** the Roles condition tree on the router call is in
  [`conditions`](src/presets/UniswapV3SingleHopPreset.sol#L99) and documented in
  [`docs/presets/uniswap-v3-single-hop.md`](docs/presets/uniswap-v3-single-hop.md).
- **Why the router directly:** for the supported MVP, we integrated Universal Router directly to
  control the command and calldata structure used by the permission preset and its verification
  tests.

**Two kinds of evidence.** Everything about the router, Permit2 and the preset in this document
comes from Foundry tests on a local Base fork at block 65,890,000
([`FORK_BLOCK`](src/config/BaseAddresses.sol#L10)). The inspector, the interface and the MCP server
have their own tests (TypeScript, on the same local fork or on recorded evidence); they show that
those components read and report the preset correctly, not additional router behaviour. The Base
mainnet deployment (eleven transactions, blocks 66,821,880 to 66,822,252, record
[`deployments/base-mainnet.json`](deployments/base-mainnet.json)) adds public-chain configuration
evidence: the owner-held WETH to Permit2 and Permit2 to router approvals read back from the chain,
and the inspector's "matches preset" at block 66,825,720, which includes the router scope and the
stored condition tree compared byte for byte with the preset
([`docs/deployments/base-mainnet-public-inspection.txt`](docs/deployments/base-mainnet-public-inspection.txt)).
It is not evidence of router execution: no swap was sent there.

## What worked well

- **The per-hop price floor is easy to bound from outside.** In 2.1.2 the V3 swap input carries
  `minHopPriceX36`, one value per hop. A permission system can require it to be at or above an
  owner-set floor with one comparison (node 11 of the
  [condition tree](docs/presets/uniswap-v3-single-hop.md#condition-tree)). A swap-level
  `amountOutMin` depends on the input amount, whereas `minHopPriceX36` allows our supported
  permission preset to express an owner-defined price floor using a single comparison.
  This floor is fixed by the owner when the role is configured; it does not follow the market. It
  is not a quote-relative slippage control (a minimum output derived from a current quote), which
  the preset does not provide.
- **The floor revert explains itself.** `V3TooLittleReceivedPerHop(hopIndex, minPrice, price)`
  returns the required and the achieved price. We decoded it and matched both values against the control swap,
  which let us attribute the rejection to the router's floor check and not to something else
  (`test_perHopFloor_isRouterRejection`,
  [`docs/spikes/05-simulation-decoding.md`](docs/spikes/05-simulation-decoding.md)).
- **Permit2 errors are precise.** `AllowanceExpired(deadline)` and `InsufficientAllowance(amount)`
  name the cause, so an expired or used-up approval is told apart from a permission rejection
  ([`KnownErrors.sol`](src/sim/KnownErrors.sol#L48)).
- **Deployed contracts and open source** made reproducible fork tests against real protocol
  behaviour possible without modifying anything.

## Integration considerations

These are things a permission integration around the Universal Router has to account for. The
command flags and entry points are protocol features, not defects.

1. **When are errors wrapped in `ExecutionFailed`?** Universal Router 2.1.2 returned
   `V3TooLittleReceivedPerHop` and `V3TooLittleReceived` directly, not inside
   `ExecutionFailed(commandIndex, message)`. Documentation on when wrapping applies was not found
   during our integration work, so our classifier accepts both forms
   ([`Classifier.sol`](src/sim/Classifier.sol#L165),
   [`05-simulation-decoding.md`](docs/spikes/05-simulation-decoding.md)).
2. **The allow-revert flag lives in the command byte.** `0x80 | command` changes behaviour, so a
   permission system has to pin the whole byte, not only the command type. Our preset requires
   `commands == 0x00`; every other value is rejected (`test_everyNonZeroCommandRejected`).
3. **Several entry points.** Besides `execute(bytes,bytes[],uint256)` the router exposes
   `execute(bytes,bytes[])` (same work, no deadline), `multicall(bytes[])` and swap callbacks.
   Scoping one `execute` and leaving another reachable would leave a gap. We allow only the deadline
   variant; the test calls each other entry point by name and checks it is rejected
   (`test_routerEntryPointsRejected`).
4. **The path is packed bytes.** `tokenIn ‖ fee ‖ tokenOut` is compared byte for byte as one
   dynamic value; there is no structured field for the pair or the fee tier to bound separately.
5. **More than one calldata encoding is accepted.** Roles does not check the length word of the
   swap input or data after the end of the calldata, and the router executed some of those
   variants, so the permitted swap has more than one accepted encoding. We
   mutated every 32-byte word of the permitted calldata: of 258 fixed variants, 201 were rejected,
   33 failed inside with nothing changed, and 24 executed. **Every executed variant was the same
   bounded swap** (input within the allowance, output to the Safe at or above the floor, nothing
   else moved). No permission-boundary violation was observed across the 258 tested variants (nor
   in the six trailing-data variants or the one- and two-word fuzz runs). This is sampled
   evidence, not a proof about every encoding; it means a verifier should not assume one
   canonical encoding ([`PresetCalldataMutation.t.sol`](test/PresetCalldataMutation.t.sol)).
6. **Three allowance layers move together (Permit2 with Roles).** In the supported preset, where
   the owner sets the ERC-20 approval to Permit2 and the Permit2 allowance to the router to the
   same budget as the Roles allowance, each swap consumes all three.
   Refilling only the Roles allowance does not restore spending: Roles allows the call and Permit2
   fails with `InsufficientAllowance` (`test_refillOnPresetStateNeedsTheApprovalsToo`). After the
   Permit2 expiry the swap fails with `AllowanceExpired`
   (`test_afterPermit2ExpiryTheSwapFailsDownstream`).
7. **Approvals are keyed by owner, token and spender, not by policy.** The ERC-20 approval is keyed
   by (Safe, input token, Permit2) and the Permit2 allowance by (Safe, input token, router). Every
   policy that relies on the same tuple shares the same approval. In a test
   configuration with two Roles roles for one agent on the same Safe, input token and router,
   applying the second permission preset overwrote the ERC-20 approval to Permit2 and the Permit2
   allowance to the router with the second budget
   (`test_secondPresetOverwritesTheSharedApprovals`,
   [`CrossRoleIsolation.t.sol`](test/CrossRoleIsolation.t.sol)). Separate Roles allowances kept
   the two roles' spending apart, but they do not create separate approval budgets: for a given
   owner, token and spender, the approval is one cap that every policy relying on it shares. Two roles on one agent is a
   test configuration here, not a supported one
   ([`docs/presets/allowance-mechanics.md`](docs/presets/allowance-mechanics.md)).

## Suggestions

- **Machine-readable command schemas** per router version: the command byte layout (including
  flags) and the ABI of each command's input, so permission systems and transaction inspectors
  decode the same structure.
- **Error-wrapping rules** documented per version, with example revert payloads for router,
  Permit2 and pool failures, so tools can attribute a failure to its layer.
- **Reference negative tests** next to the swap examples: changed recipient, extra command,
  allow-revert flag, the other entry point, malformed lengths.
- **An allowance lifecycle example**: ERC-20 approval, Permit2 allowance and expiry, and an
  external spending limit across repeated swaps and a refill.
- **An agent-oriented example**: a smart account where an agent may make one narrowly scoped swap
  while the owner keeps the approvals.

## Evidence

| What | Where |
| --- | --- |
| Router and Permit2 addresses, fork block | [`src/config/BaseAddresses.sol`](src/config/BaseAddresses.sol) |
| Preset: condition tree, swap calldata, owner calls | [`src/presets/UniswapV3SingleHopPreset.sol`](src/presets/UniswapV3SingleHopPreset.sol) |
| Preset document and limits | [`docs/presets/uniswap-v3-single-hop.md`](docs/presets/uniswap-v3-single-hop.md) |
| Router spike (authorized swap, changed recipient rejected) | [`docs/spikes/04-router-spike.md`](docs/spikes/04-router-spike.md) |
| Revert decoding and attribution | [`src/sim/Classifier.sol`](src/sim/Classifier.sol), [`src/sim/KnownErrors.sol`](src/sim/KnownErrors.sol), [`docs/spikes/05-simulation-decoding.md`](docs/spikes/05-simulation-decoding.md) |
| Preset result and tests | [`docs/spikes/07-uniswap-preset.md`](docs/spikes/07-uniswap-preset.md), [`test/UniswapPreset.t.sol`](test/UniswapPreset.t.sol), [`test/PresetNoOverlap.t.sol`](test/PresetNoOverlap.t.sol), [`test/PresetCalldataMutation.t.sol`](test/PresetCalldataMutation.t.sol) |
| Inspector, interface and MCP integration (not router behaviour) | CI run [47601757404](https://github.com/iam-dev/bursar/actions/runs/47601757404) on commit `9e27dc1`, local Base fork at block 65,890,000: inspector 42 tests, interface 115 tests and 17 hero browser checks, MCP server 62 tests and one agent run; code in [`inspector/`](inspector/), [`app/`](app/), [`mcp/`](mcp/) |
| Allowance behaviour over time, two roles on one account | [`docs/presets/allowance-mechanics.md`](docs/presets/allowance-mechanics.md), [`docs/spikes/08-allowance-fuzz.md`](docs/spikes/08-allowance-fuzz.md), [`test/CrossRoleIsolation.t.sol`](test/CrossRoleIsolation.t.sol) |
| Test run | [`docs/spikes/17-testrun.txt`](docs/spikes/17-testrun.txt): the full Foundry suite, 233 tests in 30 suites, zero failures, commit `746fdd7`, upstream Base fork block 65,890,000. This counts every Foundry test in the repository, not only the Uniswap-specific ones. Earlier runs for this document: [`docs/spikes/08-testrun.txt`](docs/spikes/08-testrun.txt), 206 tests in 25 suites, commit `166a250` (fuzz seed `0x8a11`); [`docs/spikes/18-testrun.txt`](docs/spikes/18-testrun.txt), 147 tests in 21 suites, commit `b2e5da3` |

## Limits

- Execution evidence from a local Base fork at one block. The Base mainnet deployment is
  configuration evidence only; no swap was sent there.
- One router version, one command, single hop, exact input, one pair (WETH to USDC, fee 500).
- The price floor is a fixed, owner-set bound on the price the agent may accept. It is not
  quote-relative slippage protection and does not protect against trading losses.
- The tests are evidence, not a proof or an audit.
