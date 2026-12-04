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

## 4 December 2026: keep Universal Router 2.1.2 (spike #4)

- **Decision (builder, after reviewing PR #26):** keep Universal Router 2.1.2 on Base
  (`0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40`) with command `0x00` (single-hop exact-in) only.
  The SwapRouter02 fallback is not needed.
- **Evidence:** spike #4 fork tests at Base block 65,890,000: the agent's authorized swap succeeds
  through its Roles v2.1.1 role, and a changed-recipient swap is rejected by Roles with balances and
  allowance unchanged. See `docs/spikes/04-router-spike.md`.
- **Still open for the Phase 1 gate:** malformed and nested-calldata encodings (#6), decoded and
  attributable rejections (#5), competitive validation against Zodiac and UniClaw.
