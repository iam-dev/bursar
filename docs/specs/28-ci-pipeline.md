# Spec #28: CI pipeline on every branch

Status: **awaiting builder approval**. Issue: https://github.com/iam-dev/bursar/issues/28

## Why

The builder asked (4 December 2026) for a GitHub pipeline that checks every branch. It is not a
product feature and changes no scope; it makes the README's test commands reproducible by someone
other than the author and shows a pass or fail on each pull request.

## What

One workflow, `.github/workflows/ci.yml`:

- Triggers: `push` to any branch, and `workflow_dispatch` (manual run). No `pull_request` trigger:
  a push-triggered run already shows on the pull request of a branch in this repository, and it
  keeps the RPC secret away from fork pull requests.
- Permissions: `contents: read` only. Runs for the same branch cancel each other.
- Steps: checkout with submodules; install Foundry pinned to the version used locally (1.5.1);
  `forge fmt --check`; `forge build` from clean; `forge test` with `BASE_RPC_URL` from the
  repository secret. Third-party actions are pinned to a commit.
- The fork block stays pinned in the tests, so a run is reproducible.

Not included: `script/simulate.sh` (starts a local node, slow, same outcomes as the fork tests),
deployment, coverage, gas reports, front-end jobs.

## Branching

A workflow runs only on branches that contain the file. `main` has no Foundry project until #26
and #27 are merged, so:

- `task/28-ci-pipeline` starts from the head of `task/5-simulation-decoding`. Its first run
  therefore tests exactly the approved #4 and #5 code, without changing PR #26 or PR #27.
- After the builder merges #26 and #27, `main` is merged into this branch and the pull request
  for #28 shows only the workflow, this spec and the log row.
- Every branch created from `main` after #28 is merged has the pipeline automatically.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 28.0 | This spec | Builder approves it | Approval recorded on the issue |
| 28.1 | Setup (builder): repository secret `BASE_RPC_URL` | The secret exists | The fork tests in 28.3 reach the RPC |
| 28.2 | Workflow file | File committed; `forge fmt --check`, `forge build`, `forge test` pass locally with the same commands | The three commands, run locally |
| 28.3 | First run | The run on `task/28-ci-pipeline` is green with 58 tests | Run link on the issue |
| 28.4 | Negative check | A deliberately failing commit on a throwaway branch turns the run red; the branch is deleted afterwards | Run link on the issue |
| 28.5 | Reconcile and PR | After #26 and #27 are merged: `main` merged in, run green, pull request opened, AI-use row added | PR diff shows only #28 files |

Builder-only, optional: a branch rule on `main` that requires the `ci` check.

## Limits

- The secret is never printed; the workflow does not echo the RPC URL.
- A red run caused by the RPC provider (rate limit, outage) is an infrastructure failure, not a
  test result; re-run it rather than changing tests.
