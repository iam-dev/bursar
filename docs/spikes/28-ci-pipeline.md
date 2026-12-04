# #28 CI pipeline: evidence

Workflow: `.github/workflows/ci.yml`. Spec: `docs/specs/28-ci-pipeline.md`.

## Status

**Green.** Push-triggered run on `task/28-ci-pipeline`, commit `19d16bc`:
https://github.com/iam-dev/bursar/actions/runs/47348750867 (third attempt of that run; see 28.4).
Open: 28.5 reconciliation with `main` after #26 and #27, and 28.6 after the merge.

## 28.2 Local run of the six commands

Commit `e6cb06a`, forge/anvil 1.5.1-stable, solc 0.8.28, fork block 65890000.

| Command | Result |
| --- | --- |
| `forge fmt --check` | clean |
| `forge clean`, `forge build` | builds (lint notes only) |
| `forge test` | 58 passed, 0 failed, 0 skipped, 10 suites |
| `script/simulate.sh` | five outcomes as recorded in #5: authorized action succeeded; expected rejection (Roles); expected rejection (downstream, per-hop floor); expected rejection (downstream, minimum output); inconclusive (unrelated failure) |
| `script/simulate.sh --selftest` | 8 failure modes, all inconclusive |

Regenerated record files were discarded, not committed.

## 28.3 Secret handling

- Missing secret fails the run: https://github.com/iam-dev/bursar/actions/runs/47348602920
  (commit `e6cb06a`). Step 5 failed with "The BASE_RPC_URL repository secret is missing or empty";
  every later step was skipped, none passed. This run happened because the secret did not reach
  the workflow, not on a throwaway branch as the spec planned; it shows the same behaviour.
- The secret is passed to four steps only: the check above, `forge test` and the two simulator
  steps. The spec said three; the check step needs it to test for emptiness.
- Checkout runs with `persist-credentials: false`; job permissions are `contents: read`.
- The green run's job log (918 lines) contains no RPC URL: a search for the provider host and the
  key path returns no match.

## 28.4 Pipeline execution

Run 47348750867 on commit `19d16bc`, runner `ubuntu-24.04`, forge and anvil 1.5.1-v1.5.1, about
35 seconds.

| Attempt | Result | Cause |
| --- | --- | --- |
| 1 | red at "Require the RPC secret" | the secret did not reach the workflow |
| 2 | red at `forge test`: 45 passed, 13 failed, `chain id: 84532 != 8453` | the secret pointed at Base Sepolia; the fork tests need Base mainnet |
| 3 | green | the builder corrected the secret; no code change between attempts |

Attempt 3: all eleven steps succeeded. `forge test`: 58 passed, 0 failed, 0 skipped, 10 suites.
`script/simulate.sh`: authorized action succeeded; expected rejection (Roles,
`ConditionViolation(ParameterNotAllowed)`); expected rejection (downstream,
`V3TooLittleReceivedPerHop`); expected rejection (downstream, `V3TooLittleReceived`); inconclusive
(`Error("TRANSFER_FROM_FAILED")`); simulation block 65890003 on a local fork of Base at 65890000,
state unchanged by the calls. `script/simulate.sh --selftest`: 8 failure modes, all inconclusive.
These match the #5 records.

This run validates the #4 and #5 code at this branch's commit. It attaches no check to PR #26 or
PR #27.

## Pinned versions

| Item | Pin |
| --- | --- |
| Runner | `ubuntu-24.04` |
| `actions/checkout` | `d23441a48e516b6c34aea4fa41551a30e30af803` (v6.1.0) |
| `foundry-rs/foundry-toolchain` | `dba66c27052e63476d886f22216e119ba7e615bf` (v1.9.2), `cache: false` |
| Foundry | v1.5.1 |
