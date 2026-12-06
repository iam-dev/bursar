# Base mainnet deployment of the demo Safe and Roles preset (#9)

Written 6 December 2026, about 12:15 Netherlands time, by Claude Code from the committed records.
Issue: [#9](https://github.com/iam-dev/bursar/issues/9). Spec:
[`docs/specs/09-deploy-base.md`](../specs/09-deploy-base.md).

**What this is:** public-chain *configuration* evidence: one Safe with one Roles module, configured
with the [Uniswap v3 single-hop preset](../presets/uniswap-v3-single-hop.md), deployed on Base
mainnet and read back at stated blocks. **What it is not:** execution-test evidence. No swap and
no negative control was sent on Base mainnet. The positive and negative controls come from the
local Base fork (rehearsal and test suite). A configuration match alone never gives a "verified
bounded role" result.

## Deployment

| | |
| --- | --- |
| Network | Base mainnet, chain ID 8453 |
| Safe (1.4.1 L2, 1-of-1) | [`0xB6591f7bE87E41336793377d466f93D58f118db6`](https://basescan.org/address/0xB6591f7bE87E41336793377d466f93D58f118db6) |
| Roles module (v2.1.1 proxy) | [`0x13068210Fd608720C0134B4Ff25880Ed75456343`](https://basescan.org/address/0x13068210Fd608720C0134B4Ff25880Ed75456343) |
| Owner (throwaway key, held by the builder) | `0x9a464B25A4E90803cAFf7182984587B9a0Cea726` |
| Agent (throwaway key, held by the builder) | `0x4ffd9c5a5397fcC4E6eD7Fd1d1B01B3fd21227D4` |
| Role key | `0x00d7c28159fd9d908e1fc5dad5fa4839d2ac49e63dae89e3de6705cbfd680c3b` |
| Authorized input (one-off allowance) | 0.05 WETH |
| Demo funds in the Safe | 0.03 WETH |
| Approved manifest | `0x4e588621b92a6ca2fd547e68d3b245e0cfc5cf6fa9c70109ee46702dff5fb010` (code commit `e0705eb`; approval in [`docs/decisions.md`](../decisions.md)) |
| Total fee paid (L2 execution + L1 data) | 8,973,926,208,443 wei (about 0.000009 ETH), computed from the receipts in the record |

## The eleven transactions

Sent once by the builder on the builder's machine with `script/deploy-base.sh --broadcast`, signed
with an encrypted local keystore. All eleven have receipt status 1.

| Step | Transaction | Block | Hash |
| --- | --- | --- | --- |
| 1 | Create the Safe | 66,821,880 | [`0x2b18e5b9…`](https://basescan.org/tx/0x2b18e5b973a0abb451c7e49c756d9c7e7613a69e62a2ba8f9f0bf92ce66b4548) |
| 2 | Deploy the Roles module | 66,821,910 | [`0x95567e1b…`](https://basescan.org/tx/0x95567e1b944995193984d353f18c312113401b35bec5942e1984edbeb0b5fcda) |
| 3 | Safe: enable the module | 66,821,941 | [`0x1bbc0ca1…`](https://basescan.org/tx/0x1bbc0ca12f79e8855920ea90218649ff040e065e741cf998868c0809bd663c98) |
| 4 | Safe: WETH approval to Permit2 | 66,821,973 | [`0x9df682fe…`](https://basescan.org/tx/0x9df682fe04c46a235a93e6a54b5801488510dcb38a509350392e68885b9f9c31) |
| 5 | Safe: Permit2 approval to the router | 66,822,004 | [`0x0d47951d…`](https://basescan.org/tx/0x0d47951d7a768ce2329bb1e1cd21641b186f47b6f388a2ee80c20ddd615d2c55) |
| 6 | Safe: Roles `setAllowance` | 66,822,036 | [`0x6cd5249e…`](https://basescan.org/tx/0x6cd5249e8f4780e8b5d29805f749e026db928cd451bdc0499bb52a4bd9320664) |
| 7 | Safe: Roles `scopeTarget` | 66,822,068 | [`0x1608d5e2…`](https://basescan.org/tx/0x1608d5e21e00ee5c76d7536b832761263ec75314f39fb56099c5a2674e755ae1) |
| 8 | Safe: Roles `scopeFunction` | 66,822,100 | [`0x8dd47ce4…`](https://basescan.org/tx/0x8dd47ce400ba1f43d2330daa2d88bda7588aa765e3db255e031be7f469d42a15) |
| 9 | Safe: Roles `assignRoles` (agent) | 66,822,158 | [`0x8708fb48…`](https://basescan.org/tx/0x8708fb48b52d030d94cdc4a5812d6bdbc956acf625032606e672ecb666cd2796) |
| 10 | WETH `deposit` by the owner | 66,822,219 | [`0x3f0c5f55…`](https://basescan.org/tx/0x3f0c5f55851a39446695054e64d88d9ab806ee0a270b7f0532df806c8d60e45b) |
| 11 | WETH `transfer` to the Safe | 66,822,252 | [`0x396c4cca…`](https://basescan.org/tx/0x396c4cca2310cde933c45710944dac0a6612b90a0f7d76af6fa9d4be752b2549) |

## Records

| File | What it holds |
| --- | --- |
| [`deployments/base-mainnet.manifest.json`](../../deployments/base-mainnet.manifest.json) | the approved plan: the eleven calls, parameters, gas limits and fee cap |
| [`deployments/base-mainnet.json`](../../deployments/base-mainnet.json) | receipts, Roles events, dependency code hashes and the read-back at block 66,822,252 |
| [`deployments/base-mainnet.work/broadcast.log`](../../deployments/base-mainnet.work/broadcast.log) | the launcher's output: pre-checks, each step and its state check |
| [`deployments/base-mainnet.work.stopped-wrong-password/broadcast.log`](../../deployments/base-mainnet.work.stopped-wrong-password/broadcast.log) | an earlier run that stopped at the keystore password; owner nonce 0 afterwards, nothing sent |
| [`docs/deployments/base-mainnet-verify.txt`](base-mainnet-verify.txt) | 9.4: independent historical verification from a separate Claude Code session, through Alchemy |
| [`docs/deployments/base-mainnet-public-inspection.txt`](base-mainnet-public-inspection.txt) | 9.7: the inspector's configuration match on the public chain at block 66,825,720 |
| [`docs/deployments/base-mainnet-rehearsal.txt`](base-mainnet-rehearsal.txt) | 9.2: rehearsal of the same manifest on a fork, including the 0.01 WETH positive control |

## "Done when" and criteria mapped to evidence

| Criterion | Evidence |
| --- | --- |
| **Done when:** demo Safe live on the accepted network with the preset applied and addresses recorded | Safe and Roles addresses above; read-back passed at block 66,822,252; independent `--verify` passed (`base-mainnet-verify.txt`); inspector "matches preset" at block 66,825,720 from public endpoints (`base-mainnet-public-inspection.txt`) |
| Transaction hashes, contract versions, reproducible instructions | table above; dependency code hashes and build versions in `base-mainnet.json`; commands in the spec and in `broadcast.log` |
| Fresh role key: no earlier grants or members | pre-membership gate after step 8 ("6 Roles events", `broadcast.log`): the module's Roles events since creation were exactly the expected set |
| Allowance key not referenced elsewhere | the same gate; and "Other roles: no reference to the allowance key" in the public inspection |
| Agent holds no other role, is not a Safe owner or Safe module | read-back (`readBack.agent`); "Membership" and "Agent address" checks in the public inspection |
| Agent is an externally owned account | code length 0 at block 66,822,252 (read-back) and at 66,825,720 (inspection). That the key was generated independently and is held by the builder is the builder's statement |
| Roles owner, avatar and target are the Safe; module enabled; v2.1.1 proxy | read-back (`readBack.roles`, `readBack.safe.modules`); "Roles module" check in the public inspection |
| Six owner calls in the order of `ownerCalls`, membership last | steps 4 to 9 above, each with one `ExecutionSuccess` and no `ExecutionFailure`; checked against the manifest's calldata by `--verify` |

## Three results, kept apart

| Result | For this deployed role |
| --- | --- |
| 1. Configuration match | **matches preset** at block 66,825,720 (public chain) |
| 2. Execution-test evidence | not from this deployment. From the local Base fork: the rehearsal's positive control and the test suite's controls |
| 3. Overall role verification | **not established on the public chain**: result 2 has no public-chain evidence |

## Limits

- The read-back and `--verify` are historical: they show the state at block 66,822,252, not now.
  The current state is what the inspector reads, at the block it names.
- Each live inspection replays the Roles history from block 66,821,910 in `eth_getLogs` requests of
  1,000 blocks. Base makes about 1,800 blocks an hour, so the number of requests grows by about two
  per hour. Free public endpoints may slow down or rate-limit it; the interface then shows
  "unknown", not a false result.
- The owner holds unrestricted authority over the Safe by design; that is outside the verified scope.
- RPC answers cannot be authenticated from inside the tools. The broadcast compared two endpoints
  chosen by the builder; `--verify` was repeated through Alchemy from a separate session. That
  raises the bar; it does not authenticate any provider.
