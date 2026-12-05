# Why build Bursar?

**Know what your agent can do with your treasury.**

*Verify before you delegate.*

> Product rationale and illustrative design — 3 December 2026. Not a report of completed implementation or verified onchain results.

> **Update, 5 December 2026:** this rationale is kept as written on 3 December. The competitive validation against Zodiac's tooling and UniClaw was accepted on 5 December; see [`docs/decisions.md`](decisions.md#5-december-2026-phase-1-competitive-validation-accepted-for-the-hackathon-scope).

## The problem

Giving autonomous agents financial authority requires more than configuring permissions. Treasury operators need to understand what deployed permissions actually authorize, whether supported restrictions behave as intended, and what remains unverified.

## Where Bursar fits

![Where Bursar fits: Safe custody, Zodiac Roles authorization, Bursar verification](assets/where-bursar-fits.svg)

Safe holds treasury assets. Zodiac Roles defines and enforces permissions and already offers inspection and testing capabilities. Bursar aims to combine inspection, targeted execution tests and understandable evidence into a repeatable workflow for treasury operators. Uniswap is the planned swap integration on Base.

## Illustrative prototype

![Illustrative Bursar interface showing authorized input and example test outcomes](assets/illustrative-prototype.svg)

All values and outcomes are fictional. Authorized input is not a maximum-loss estimate. Actual evidence must identify the chain, Safe, role, agent and inspected block.

## Why it is worth building

- **Distinct user need:** treasury operators need to evaluate delegated authority, not merely create it.
- **Technical substance:** exact preset matching, same-block simulation, decoded restriction failures, cumulative allowance fuzz tests and permission drift.
- **Demonstrable value:** show a valid swap, test prohibited actions, change permissions, then revoke the role and retest.
- **Focused scope:** one supported deployed role and a single swap integration, with explicit unknown and inconclusive states.

## Originality and competitive risk

The stack itself is not novel. [UniClaw](https://ethglobal.com/showcase/uniclaw-4r2mh) is a relevant prior submission to investigate, and [Zodiac](https://www.zodiac.eco/) already supports permission tooling. Bursar must demonstrate added workflow value rather than claim these capabilities do not exist elsewhere. No claim of being first is made.

## Go/no-go gate

During Phase 1, prove a valid swap and targeted negative controls with attributable outcomes. Establish whether the workflow adds meaningful value beyond existing tools. Reconsider the approach if Bursar merely displays existing configuration data or cannot distinguish permission failures from unrelated failures.

## Limits

Bursar does not certify wallet security, guarantee against trading losses or replace enforcement. Unsupported configurations, unexplained failures and unexamined authority paths remain unverified. A preset match alone is not proof of execution behavior.

Hackathon feasibility is a hypothesis worth testing; commercial demand is not yet established.

## Sources and attribution

- [Bursar project workspace](https://app.notion.com/p/4231bb1b70ea802d9615e864dc11ec13)
- [Execution plan](https://app.notion.com/p/4231bb1b70ea8140876df2b74dc80483)
- [Project coding context](../CLAUDE.md)

Drafted with ChatGPT on 3 December 2026 from the project discussion; diagrams recreated as SVG illustrations. No implementation changes or live tests were performed. Record this session in AI-USE.md when integrating the files.
