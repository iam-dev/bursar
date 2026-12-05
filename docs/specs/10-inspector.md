# #10 Inspector: exact match, block number, scope of claim (spec)

Drafted Sat 5 December 2026, about 01:10, by Claude Code. **Status: draft, awaiting the builder's
approval and three decisions (section "Decisions for the builder").** Issue:
[#10](https://github.com/iam-dev/bursar/issues/10). Branch: `task/10-inspector` (push needs the
builder's permission). #9 is deferred (builder, 5 December: no access to the mainnet wallet), so
#10 is built and tested against Safes deployed on a local fork of Base.

**Goal:** given a Safe, its Roles module, a role key and an agent address, read the live
configuration at one stated block and answer result 1 of the evidence classification: **matches
preset**, **permission mismatch** or **unknown**, with the reasons, and the scope of the claim.
It reports; it never changes or revokes anything.

## "Done when" (Notion, issue #10)

> Returns "matches preset" on the demo Safe and "unknown" on a modified one; shows the block read;
> names the inspected role; checks owner and module paths; lists additional roles and unsupported
> authority paths as outside the verified scope.

The ten additional criteria on the issue (3 and 4 December, from #7 and #8) are kept as they are
and each maps to a check or a test below.

**With #9 deferred:** "the demo Safe" is, for now, a Safe deployed by the #9 plan on a local fork
of Base. The same inspector is run on the mainnet demo Safe once #9 is deployed; until then the
done-when is met on the fork only, and the issue says so.

## Not in scope

- Execution tests (result 2; #12) and the overall verdict (result 3). #10 produces result 1 and
  the scope of claim only; it never says "verified".
- The interface (#11). #10 is a library and a command-line tool whose output the interface reads.
- Any preset other than the one supported (#7, Universal Router 2.1.2, one single-hop v3 swap),
  any Roles version other than v2.1.1, periodic allowances, contract agents, multiple roles for
  one agent: all are reported as "unknown" with the reason, never interpreted.
- Revoking or repairing anything; reading or trusting the #9 deployment record.

## How the configuration is read

Roles v2.1.1 keeps permissions in internal mappings (no public getter for members, targets or
function scopes) and the condition tree in the code of a separate storage contract. A fork
experiment (5 December, 01:00) confirmed what the owner calls write: the allowance record, the
target clearance (`2` = function level) for `(roleKey, router)`, a scope header for
`(roleKey, router, selector)` that holds the address of the contract storing the packed
conditions, and the membership slot. So the inspector uses two independent sources:

1. **Events (completeness).** Every change to a Roles v2.1.1 module is made by an owner call
   that emits an event, and the module's code is fixed (the mastercopy fingerprint). Replaying
   all logs of the module from its creation block to block N lists every role, member, target,
   function scope, allowance and unwrapper that was ever set. An event the inspector does not
   recognise is "unknown".
2. **Storage at block N (current state).** For every key the replay produced, the inspector reads
   the corresponding storage slot at N (`eth_getStorageAt`), and the condition storage contract's
   code. Replay and storage must agree; a disagreement is "unknown".

The expected values are literals pinned on the fork from the #7 preset: slot positions, the scope
header's options, the exact packed condition bytes (compared byte for byte, not through
`conditionsHash`), the allowance record shape.

**One block.** The block number N and its hash are fixed first; every read names N; the hash is
read again at the end and must be unchanged (a reorganisation or a provider that ignores the
block parameter gives "unknown"). The output shows N, its hash and its timestamp.

## Checks

Any failed read, timeout or malformed answer is "unknown" (fail closed).

| Area | Matches only if | Otherwise |
| --- | --- | --- |
| Network and code | chain 8453; Safe singleton, Roles mastercopy, router, Permit2, tokens and pool have their pinned code hashes | unknown |
| Safe | proxy of the 1.4.1 L2 singleton; no guard; fallback handler as expected; complete module list = [Roles] | extra module or guard: permission mismatch; unreadable or unsupported: unknown |
| Owners | read and listed. Owners have full authority over the Safe: listed as outside the verified scope, never as verified | agent is an owner: permission mismatch |
| Roles wiring | proxy of the v2.1.1 mastercopy; owner = avatar = target = the Safe; enabled on the Safe | permission mismatch |
| Agent | no contract code at N; not a Safe module; no default role | code: unknown (unsupported); otherwise mismatch |
| Role grants | exactly: target `router` scoped at function level, one function `execute` scoped with the preset's packed conditions and execution options None; nothing else ever left in force for this role key | any other target, function, wildcard or option: permission mismatch |
| Membership | the agent is a member of this role and of no other role; no other member of this role | permission mismatch |
| Allowance | refill 0, period 0, max refill = no cap; balance at most the 0.05 WETH budget; timestamp not after N; referred to by this role's tree only | periodic refill or overflow-prone values: unknown (unsupported); shared key or balance above budget: mismatch |
| Unwrappers | none set for the router | unknown (unsupported) |
| Approvals | Safe to Permit2 and Permit2 to router for WETH at most the budget; Permit2 expiry and nonce read | above budget: mismatch; expired or spent: reported (it limits what the role can do, it does not widen it) |

**Reported with the result, never as part of a match:** the remaining allowance balance with the
block timestamp it was read at (no refill arithmetic: the preset is one-off), the Safe's WETH and
USDC balances, other roles on the module and their members, the owners. Shared resources are
named as the Safe's, not the role's: ERC-20 approvals, Permit2 allowances and funds.

## Output

A JSON object and a plain summary from the same data:

- `result`: `matches preset` / `permission mismatch` / `unknown`, and `reasons` (code, plain
  sentence, the evidence: event, slot or read).
- `block`: number, hash, timestamp. `inspected`: Safe, Roles module, role key, agent.
- `scopeOfClaim`: what was checked (owner path, module path, guard, this role's grants and
  members), what lies outside the verified scope (owners, other roles and their members, approvals
  to spenders other than the preset's, anything not on Base), and what is unsupported.
- Large integers as decimal strings.

The wording follows CLAUDE.md: no "safe" as a claim, "secure" or "guaranteed"; a match is
"matches preset", never "verified".

## Approaches (decision 1)

- **A (recommended): TypeScript library and command-line tool with viem**, in `inspector/`, tested
  with vitest against a local anvil fork of Base on which a forge script deploys the demo Safe and
  the modified variants. The interface (#11) can import it directly in the browser or a server
  route; no forge at run time. Cost: a Node project in the repository (viem, vitest,
  TypeScript), and the variant fixtures written once in Solidity.
- **B: forge script with `vm.load`.** Fastest to write, reuses every Solidity fixture and check,
  and `--fork-block-number` pins the block. But the interface would need a server that runs forge
  for every inspection, which a static or serverless demo host does not offer.

## Decisions for the builder

1. **Approach:** A (TypeScript + viem, vitest; Node 22, which this session has) or B. CLAUDE.md
   asks for confirmation before choosing the front-end stack; A fixes viem for the inspector, not
   the interface framework.
2. **Inspection of other addresses.** Your decision of 4 December: live reads are kept for the
   demo Safe only, and any other address gets "unknown" or "unsupported", never assurance.
   Proposed: the inspector reads any address it is given (that is how the modified variants are
   tested), and a Safe that is not in a short list of known demo deployments gets
   "unknown (outside the supported demonstration)" in result 1 even when it would match. Or: allow
   "matches preset" for any address, since result 1 alone is never assurance.
3. **Branch:** permission to push `task/10-inspector`.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 10.0 | Spec and decisions | approved; decisions in `docs/decisions.md`; checklist on issue #10 and the Notion task | builder approval |
| 10.1 | Storage facts pinned | a Solidity fork test pins, for the #7 preset at the pinned block: the slot of each read (members, target clearance, scope header, allowance), the header's options field, the packed condition bytes, and the topic of every Roles v2.1.1 event; the inspector's literals are taken from it | `forge test --match-contract RolesStorageLayoutTest` |
| 10.2 | Reader and fixtures | `inspector/` project; block-pinned reader (number, hash before and after); `script/InspectorFixtures.s.sol` deploys the demo Safe and each variant on a local anvil fork and writes their addresses | `npm test` in `inspector/` (reader tests) |
| 10.3 | Replay and storage cross-check | every event decoded or "unknown"; replay and storage agree on the demo Safe | vitest |
| 10.4 | Classification, scope of claim, CLI | `node inspector/cli inspect --safe ... --role ... --agent ... [--block N]` prints the summary and writes the JSON | vitest; CLI run on the fork |
| 10.5 | Regression tests | "matches preset" on the demo Safe; on variants: missing or unreadable data, changed allowance, periodic refill, extra owner, enabled module, guard, other role for the agent, second member, extra target or function, wildcard, shared allowance key, contract agent, unwrapper, approval above budget, inconsistent block reads, unknown event: each gives the expected "permission mismatch" or "unknown", never a match | `npm test` |
| 10.6 | Result and mirroring | result section mapping the done-when and each criterion to its test; `AI-USE.md`; checklists; CI runs the inspector tests; pull request. No `FEEDBACK.md` change (the inspector reads Roles and Safe only, no Uniswap finding expected; if one appears, the maintenance rule applies) | full suite and `npm test` |

## Review focus

1. **Event completeness depends on the provider.** A provider that drops logs would hide a grant.
   Storage reads for the expected keys cannot show grants under keys the inspector does not know.
   Mitigation within scope: logs read in small ranges with counts checked against the replay's
   expectations; the limit is stated in the output.
2. **Removed grants.** A grant that was made and later revoked must not count as in force; one
   that was revoked and re-made must. Tested.
3. **A spent allowance** (after the agent's swap) still matches the preset: the configuration is
   unchanged, the remaining balance is reported. A balance above the budget is a mismatch.
4. **Expired Permit2 approval** reduces what the role can do; it is reported, not a match failure.
5. **Ownership transfer of the Roles module** to an address other than the Safe: mismatch.

## Limits known in advance

- Result 1 only. A configuration match never implies that execution tests pass, and neither gives
  "verified within scope" alone.
- Roles v2.1.1, Safe 1.4.1 and the one preset only; anything else is "unknown".
- The inspector depends on the RPC provider's answers; it cannot authenticate the provider.
