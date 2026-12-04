# Spike #5 result: read-only simulation and revert-reason decoding

Fri 4 December 2026, Claude Code, branch `task/5-simulation-decoding`. Spec:
[docs/specs/05-simulation-decoding.md](../specs/05-simulation-decoding.md). In progress; sections
are filled in as the subtasks are completed.

## 5.1 Baseline

Branch created from the final `task/4-router-spike` head (`a9a977f`), because PR #26 was not yet
merged when work began (builder decision 2). To be reconciled with `main` after the merge. The 24
tests from #4 pass on this branch (forge 1.5.1-stable, fork block 65,890,000).
