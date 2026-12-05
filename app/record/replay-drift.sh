#!/usr/bin/env bash
# #15.5 Reset and replay the permission-drift demonstration twice (spec 15, A6, A7, F2). Each run
# starts its own fresh loopback anvil at the pinned Base block, deploys every fixture, records the
# drift transition with all its checks, and writes to its own scratch directory (never over the
# committed record). Then the two runs are validated and compared. Needs BASE_RPC_URL (upstream,
# given to anvil only) and Foundry on PATH. Usage (from app/): record/replay-drift.sh [out-dir]
set -euo pipefail
OUT="${1:-$(mktemp -d)}"
for run in 1 2; do
  mkdir -p "$OUT/run$run"
  echo "== replay $run: fresh fork, fixtures, drift transition -> $OUT/run$run"
  BURSAR_RECORD_ONLY=drift BURSAR_RECORD_OUT="$OUT/run$run" npm run --silent record
done
node record/replay-drift.mjs "$OUT/run1/drift.json" "$OUT/run2/drift.json"
