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

## 4 December 2026: C8b accepted for the Phase 1 gate with a documented limitation (#6)

- **Decision (builder, final review of PR #32):** the malformed-encoding control C8b (declared
  path length beyond the calldata) is accepted as sufficient fork-test evidence for the Phase 1
  gate, with the limitation below stated wherever it is shown. No further investigation.
- **What the fork test establishes:** the call is stopped inside Roles before it reaches the Safe
  or the router, nothing executes and the monitored state is unchanged. A declared length of `0x80`
  gets a decoded `ParameterNotAllowed`; `0x81`, the first whose slice ends beyond the calldata, gets
  a revert with empty data. This matches the unchecked calldata slice in `Decoder.pluck` at the
  pinned Roles commit.
- **Limitation:** no reason is decoded. Bursar's classifier reports C8b as **inconclusive**, and it
  must keep doing so; the control is never shown as an expected rejection or as verified.
- **Also accepted in the same review:** `CalldataOutOfBounds()` stays inconclusive in the
  classifier; `PathHead` attribution is word-level; the eight signed controls and the 93-test
  result; legacy gas pricing for the local fixture deployment in both scripts, including the
  change on `task/30-feedback-demo` outside that branch's original scope.
- **Not decided here:** the Phase 1 gate itself. The builder approves it after the merges.
- Evidence: `docs/spikes/06-fork-controls.md`, `test/StructuralControls.t.sol`.
