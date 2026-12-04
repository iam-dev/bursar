# Decisions

Decisions taken by the builder, with date and reason. Claude Code records them; it does not make them.

## 4 December 2026: Base is the deployment network (kickoff gate item 5)

- **Decision (builder):** keep Base (chain 8453) as the only deployment network. Ethereum mainnet is not adopted.
- **Evidence:** the Uniswap prize text names no network restriction (prizes page, 4 Dec). For general
  judging no network rule was found; Base is in the event's technology list, which is not an acceptance rule.
- **Residual risk:** an unstated general-judging network rule. Hedge: chain-specific addresses and
  fork settings live in one per-chain config, so a different network would be a config change and
  redeploy, not a rewrite.
- **Why not Ethereum first:** a scope change; much higher gas for repeated demo deployments, swaps and
  revocations; no technical gain (Universal Router, Permit2, Safe and Roles v2 exist on both).
