# #28 CI pipeline: evidence

Workflow: `.github/workflows/ci.yml`. Spec: `docs/specs/28-ci-pipeline.md`.

## Status

**Not yet green.** The workflow is in place and its six commands pass locally. The first run on
GitHub stopped at the "Require the RPC secret" step: the workflow received an empty
`BASE_RPC_URL`. Subtasks 28.4 to 28.6 are open until a run is green.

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
- Still open: search of a green run's log for the RPC URL.

## Pinned versions

| Item | Pin |
| --- | --- |
| Runner | `ubuntu-24.04` |
| `actions/checkout` | `d23441a48e516b6c34aea4fa41551a30e30af803` (v6.1.0) |
| `foundry-rs/foundry-toolchain` | `dba66c27052e63476d886f22216e119ba7e615bf` (v1.9.2), `cache: false` |
| Foundry | v1.5.1 |
