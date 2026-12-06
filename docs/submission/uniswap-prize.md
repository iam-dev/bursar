# Uniswap Foundation prize: why Bursar applies

For the ETHGlobal submission form ("Be sure to explain why your project is applicable for these
prizes"). Issue #18, subtask 18.9. Paragraph written by the builder, 6 December 2026; links added by
Claude Code, pinned to commit `2db429f` (as in the README). Not yet submitted.

## Paragraph (paste-ready)

Bursar integrates Uniswap Universal Router 2.1.2 and Permit2 on Base to demonstrate verifiable financial permissions for autonomous agents. Using Safe and Zodiac Roles, we constrain an agent to a specific WETH-to-USDC swap with a fixed recipient, token pair, fee tier, minimum-price condition and cumulative input allowance. Our local-fork demonstration shows an agent receiving a decoded permission rejection, revising its proposed trade and successfully executing a permitted Uniswap swap. Bursar makes the integration's permission configuration and execution evidence accessible to treasury operators and agents through a web interface and MCP.

## Implementation links (paste after the paragraph)

- Universal Router 2.1.2 and Permit2 addresses on Base: https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/config/BaseAddresses.sol#L22-L23
- Condition tree on the router call (command, pair, fee, recipient, price floor, allowance): https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/UniswapV3SingleHopPreset.sol#L99-L117
- Swap calldata builder: https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/presets/UniswapV3SingleHopPreset.sol#L84-L97
- Router and Permit2 error decoding: https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/sim/KnownErrors.sol#L41-L49 and https://github.com/iam-dev/bursar/blob/2db429f68fdfa3487e46c99ffb52429791a1d3f2/src/sim/Classifier.sol#L160-L172 (downstream router or Permit2 failure, including unwrapping `ExecutionFailed`)
- Developer feedback: https://github.com/iam-dev/bursar/blob/main/FEEDBACK.md

## Evidence behind the paragraph

- The demonstration is the recorded agent run
  [`mcp/evidence/agent-transcript-d65a7e4.json`](../../mcp/evidence/agent-transcript-d65a7e4.json),
  on a local anvil fork of Base (upstream block 65,890,000), not public Base. The agent is a
  deterministic rule, not a language model. Its first proposal (0.08 WETH) was rejected in the
  pre-flight simulation with `ConditionViolation(AllowanceExceeded)`; it revised to 0.01 WETH, and
  the swap executed in local-fork block 65,890,315.
- Public deployment on Base is pending (#9); the paragraph does not claim one.
