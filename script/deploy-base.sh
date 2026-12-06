#!/usr/bin/env bash
# #9 Deployment of the demo Safe and its Roles module on Base (docs/specs/09-deploy-base.md).
#
#   script/deploy-base.sh --plan <owner> <agent> [out]      read-only: write the manifest, print its hash
#   script/deploy-base.sh --rehearse <manifest> [log]       local anvil fork: all eleven transactions,
#                                                           every check, then the positive control
#   script/deploy-base.sh --broadcast <manifest> <hash>     Base mainnet, builder's machine only
#   script/deploy-base.sh --verify <manifest> <record>      read-only: repeat the read-back
#   script/deploy-base.sh --rehearse-signing [agent]          fork only: the keystore signing path
#   script/deploy-base.sh --selftest                        the receipt checks against made-up receipts
#
# The mode is always given explicitly. What each mode may touch:
#   --plan, --verify   BASE_RPC_URL, read-only. No signer.
#   --rehearse         its own anvil on loopback, forked from BASE_RPC_URL. Senders are impersonated
#                      on that node; it refuses to start if any signing variable is set.
#   --broadcast        DEPLOY_RPC_URL (not loopback, not anvil) and TRUSTED_BASE_RPC_URL (a second,
#                      independent provider) and DEPLOY_KEYSTORE_ACCOUNT (an encrypted Foundry
#                      keystore; the password is asked for once and never stored or printed).
#
# Chain ID 8453, code hashes and predicted addresses are identical on any fork of Base, so none of
# them proves an endpoint is Base mainnet, and neither does a typed confirmation. The launcher
# separates the configurations, refuses anvil for a broadcast and compares two endpoints. It
# cannot authenticate an RPC endpoint: choose two providers you trust.
#
# On any failure after the first transaction the launcher stops, sends nothing more and keeps the
# confirmed receipts. There is no resume mode and no owner call is ever repeated: recovery is the
# builder's decision (a repeated allowance or approval could restore authorized input already used).
set -euo pipefail
cd "$(dirname "$0")/.."

readonly CHAIN_ID=8453
LOCAL=""
readonly SCRIPT=script/DeployBase.s.sol
readonly WETH=0x4200000000000000000000000000000000000006
readonly USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
readonly ROUTER=0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40
readonly FUNDING_WEI=30000000000000000        # 0.03 WETH (builder decision, 5 Dec 2026)
readonly EXPIRY_SECONDS=$((30 * 24 * 3600))   # Permit2 expiry: 30 days, fixed once at --plan
readonly PRIORITY_FEE_WEI=1000000             # 0.001 gwei
readonly T_EXECUTION_SUCCESS=0x442e715f626346e8c54381002da614f62bee8d27386535b2521ec8540898556e
readonly T_EXECUTION_FAILURE=0x23428b18acfb3ea64b08dc0c1d296ea9c09702c09083ca5272e64d115b687d23
readonly SIGNING_VARS="PRIVATE_KEY MNEMONIC ETH_PRIVATE_KEY OWNER_PRIVATE_KEY AGENT_PRIVATE_KEY DEPLOYER_PRIVATE_KEY ETH_KEYSTORE ETH_KEYSTORE_ACCOUNT ETH_PASSWORD ETH_FROM DEPLOY_KEYSTORE_ACCOUNT"

die() { echo "deploy-base.sh: $*" >&2; exit 1; }
say() { echo "$*" | tee -a "$LOG"; }

LOG=/dev/null
FAULT=""
SEND_MODE=unlocked
RECEIPT_TRIES=90
MANIFEST_HASH=""
ANVIL_PID=""
SECRET_DIR=""
REHEARSAL_KEYSTORE=""   # set only by --rehearse-signing; never read from the environment
REHEARSAL_OUT=sim-out/rehearsal
cleanup() {
  [ -z "$ANVIL_PID" ] || kill "$ANVIL_PID" 2>/dev/null || true
  [ -z "$SECRET_DIR" ] || rm -rf "$SECRET_DIR"
}
trap cleanup EXIT

# ---- small helpers ---------------------------------------------------------------------------

mf() { jq -er "$1" "$MANIFEST"; }                      # a manifest field
lc() { tr 'A-F' 'a-f' <<<"$1"; }                       # lower-case hex

# fscript RPC BLOCK SIG ARGS...: a read-only forge script call at one block ("latest" = current).
fscript() {
  local rpc=$1 block=$2 rc=0 tmp; shift 2
  local at=()
  [ "$block" = latest ] || at=(--fork-block-number "$block")
  tmp=$(mktemp)
  forge script "$SCRIPT" --rpc-url "$rpc" "${at[@]}" --sig "$@" > "$tmp" 2>&1 || rc=$?
  sed -n '/^== Logs ==/,$p' "$tmp" | sed '1d;/^$/d;s/^  //' | tee -a "$LOG"
  [ "$rc" -eq 0 ] || grep -E '^Error|revert|check:|precheck:|fingerprint:|logs:|manifest:' "$tmp" | head -5 | tee -a "$LOG"
  rm -f "$tmp"
  return "$rc"
}

# check_receipt FILE: receipt status must be 1.
check_receipt() {
  jq -e '.status == "0x1" or .status == 1 or .status == "1"' "$1" >/dev/null
}

# check_safe_receipt FILE SAFE: an ExecutionSuccess log from the Safe, and no ExecutionFailure.
check_safe_receipt() {
  local safe; safe=$(lc "$2")
  jq -e --arg safe "$safe" --arg ok "$T_EXECUTION_SUCCESS" --arg bad "$T_EXECUTION_FAILURE" '
    [.logs[] | select((.address | ascii_downcase) == $safe)] as $l
    | ([$l[] | select(.topics[0] == $ok)] | length) == 1
      and ([$l[] | select(.topics[0] == $bad)] | length) == 0' "$1" >/dev/null
}

# roles_logs RPC FROM TO OUT: every log of the Roles module in [FROM, TO], in order, ten blocks
# per request (some providers cap the range of eth_getLogs).
roles_logs() {
  local rpc=$1 from=$2 to=$3 out=$4 a b
  echo '[]' > "$out.all"
  a=$from
  while [ "$a" -le "$to" ]; do
    b=$((a + 9)); [ "$b" -le "$to" ] || b=$to
    cast logs --rpc-url "$rpc" --from-block "$a" --to-block "$b" --address "$ROLES" --json > "$out.part" \
      || die "could not read the Roles logs for blocks $a to $b"
    jq -s '.[0] + .[1]' "$out.all" "$out.part" > "$out.tmp" && mv "$out.tmp" "$out.all"
    a=$((b + 1))
  done
  jq '{count: length, logs: [.[] | {topics, data, transactionHash, logIndex, blockNumber, address}]}' \
    "$out.all" > "$out"
  rm -f "$out.all" "$out.part"
}

# write_partial STEP OUTCOME REASON: what was submitted and confirmed before a stop. OUTCOME is
# not-submitted, submitted-unconfirmed, confirmed-reverted or confirmed-check-failed. No recovery
# is attempted and no transaction is retried.
write_partial() {
  local n=$1 outcome=$2 reason=$3 files=() k
  for k in $(seq 1 11); do [ -f "$OUT/receipt-$k.json" ] && files+=("$OUT/receipt-$k.json"); done
  jq -n --arg reason "$reason" --arg outcome "$outcome" --argjson step "$n" --arg hash "$MANIFEST_HASH" \
    --arg pending "$(cat "$OUT/hash-$n.txt" 2>/dev/null || true)" \
    --slurpfile r <(if [ "${#files[@]}" -gt 0 ]; then jq -s . "${files[@]}"; else echo '[]'; fi) \
    '{manifestHash: $hash, stoppedAtStep: $step, outcome: $outcome, reason: $reason,
      transactionHashOfStoppedStep: (if $pending == "" then null else $pending end), confirmed: $r[0]}' > "$PARTIAL"
  say ""
  say "STOPPED at step $n: $outcome: $reason"
  case "$outcome" in
    not-submitted) say "Step $n has no transaction hash: it was not submitted." ;;
    submitted-unconfirmed) say "Step $n WAS SUBMITTED (hash $(cat "$OUT/hash-$n.txt")) but its confirmation is unknown. It may still be mined. Look it up; do not resend." ;;
    *) say "Step $n was mined (hash $(cat "$OUT/hash-$n.txt"))." ;;
  esac
  say "Receipts confirmed before the stop: ${#files[@]}. Record of the stop: $PARTIAL"
  say "Nothing more was sent. No recovery is attempted and nothing is retried: the builder decides."
  exit 1
}

# send_step N RPC SEND_FLAGS...: submit step N from the frozen fields in memory. The transaction
# hash is written to $OUT/hash-N.txt before confirmation is awaited. With a keystore, the
# transaction is signed first and its hash written before it is published at all.
send_step() {
  local n=$1 rpc=$2; shift 2
  local i=$((n - 1)) raw hash
  local common=(--value "${TX_VALUE[$i]}" --gas-limit "${TX_GAS[$i]}" --gas-price "$MAX_FEE"
    --priority-gas-price "$PRIORITY_FEE_WEI" --rpc-url "$rpc")
  if [ "$SEND_MODE" = keystore ]; then
    raw=$(cast mktx "${TX_TO[$i]}" "${TX_DATA[$i]}" "${common[@]}" "$@" 2>"$OUT/send-$n.err") \
      || write_partial "$n" not-submitted "could not sign ($(head -c 200 "$OUT/send-$n.err" | tr '\n' ' '))"
    hash=$(cast keccak "$raw")
    echo "$hash" > "$OUT/hash-$n.txt"
    cast publish "$raw" --async --rpc-url "$rpc" > "$OUT/publish-$n.out" 2>"$OUT/send-$n.err" \
      || write_partial "$n" submitted-unconfirmed "publishing returned an error; the transaction may have reached the network ($(head -c 200 "$OUT/send-$n.err" | tr '\n' ' '))"
  else
    hash=$(cast send "${TX_TO[$i]}" "${TX_DATA[$i]}" "${common[@]}" --async "$@" 2>"$OUT/send-$n.err") || true
    if ! [[ "$hash" =~ ^0x[0-9a-fA-F]{64}$ ]]; then
      write_partial "$n" not-submitted "no transaction hash returned ($(head -c 200 "$OUT/send-$n.err" | tr '\n' ' '))"
    fi
    echo "$hash" > "$OUT/hash-$n.txt"
  fi
  say "  submitted: hash $hash"
  local tries=0
  while :; do
    if cast receipt "$hash" --async --json --rpc-url "$rpc" > "$OUT/receipt-$n.tmp" 2>/dev/null \
        && jq -e '.blockNumber != null' "$OUT/receipt-$n.tmp" >/dev/null 2>&1; then
      mv "$OUT/receipt-$n.tmp" "$OUT/receipt-$n.json"
      return 0
    fi
    tries=$((tries + 1))
    [ "$tries" -lt "$RECEIPT_TRIES" ] || { rm -f "$OUT/receipt-$n.tmp"; write_partial "$n" submitted-unconfirmed "no receipt after $tries attempts"; }
    sleep 2
  done
}

# frozen_ok: the frozen manifest copy is unchanged since validation (the fields sent come from
# memory; this catches an attempt to edit the copy the checks read).
frozen_ok() {
  [ "$(sha256sum "$MANIFEST" | cut -d' ' -f1)" = "$MANIFEST_SHA" ] || die "the frozen manifest copy changed during the run; stopping"
}

# run_steps RPC SEND_FLAGS...: the eleven transactions of the manifest, one at a time, each
# followed by its receipt checks and the state check at the block it was mined in.
run_steps() {
  local rpc=$1; shift
  local n block
  for n in $(seq 1 11); do
    frozen_ok
    say ""
    say "step $n/11  to ${TX_TO[$((n - 1))]}  value ${TX_VALUE[$((n - 1))]} wei  gas limit ${TX_GAS[$((n - 1))]}"
    if [ "$FAULT" = "pending:$n" ]; then
      cast rpc evm_setAutomine false --rpc-url "$rpc" >/dev/null
      RECEIPT_TRIES=3
      say "  (rehearsal fault injected: mining stopped, so this step cannot be confirmed)"
    fi
    send_step "$n" "$rpc" "$@"
    block=$(cast to-dec "$(jq -r .blockNumber "$OUT/receipt-$n.json")")
    say "  hash $(jq -r .transactionHash "$OUT/receipt-$n.json")  block $block  gas used $(cast to-dec "$(jq -r .gasUsed "$OUT/receipt-$n.json")")"
    check_receipt "$OUT/receipt-$n.json" || write_partial "$n" confirmed-reverted "receipt status is not 1"
    if [ "$n" -ge 3 ] && [ "$n" -le 9 ]; then
      check_safe_receipt "$OUT/receipt-$n.json" "$SAFE" \
        || write_partial "$n" confirmed-reverted "no ExecutionSuccess from the Safe, or an ExecutionFailure, in the receipt"
      say "  ExecutionSuccess from the Safe: yes; ExecutionFailure: none"
    fi
    [ "$n" -ne 2 ] || ROLES_FROM_BLOCK=$block
    # Rehearsal only (REHEARSAL_FAULT): code:n gives the agent code after step n; pending:n stops
    # mining before step n. Both exercise the stop paths on the local fork.
    if [ "$FAULT" = "code:$n" ]; then
      cast rpc anvil_setCode "$AGENT" 0x00 --rpc-url "$rpc" >/dev/null
      cast rpc anvil_mine --rpc-url "$rpc" >/dev/null
      block=$((block + 1))
      say "  (rehearsal fault injected: the agent address now has code)"
    fi
    fscript "$rpc" "$block" "check(string,uint256)" "$MANIFEST" "$n" \
      || write_partial "$n" confirmed-check-failed "state check failed after the transaction"
    if [ "$n" -eq 8 ] || [ "$n" -eq 9 ]; then
      roles_logs "$rpc" "$ROLES_FROM_BLOCK" "$block" "$OUT/roles-logs-$n.json"
      fscript "$rpc" "$block" "gate(string,string,bool)" "$MANIFEST" "$OUT/roles-logs-$n.json" "$([ "$n" -eq 9 ] && echo true || echo false)" \
        || write_partial "$n" confirmed-check-failed "$([ "$n" -eq 8 ] && echo "pre-membership gate failed; membership was NOT assigned" || echo "Roles events after membership are not the expected ones")"
    fi
  done
}

# read_back RPC RECORD: one block, every check, then the record.
read_back() {
  local rpc=$1 record=$2 block hash
  block=$(cast to-dec "$(jq -r .blockNumber "$OUT/receipt-11.json")")
  roles_logs "$rpc" "$ROLES_FROM_BLOCK" "$block" "$OUT/roles-logs-final.json"
  fscript "$rpc" "$block" "gate(string,string,bool)" "$MANIFEST" "$OUT/roles-logs-final.json" true || die "read-back: Roles events"
  fscript "$rpc" "$block" "readback(string,string)" "$MANIFEST" "$OUT/readback.json" || die "read-back failed"
  hash=$(cast block "$block" --rpc-url "$rpc" --json | jq -r .hash)
  jq -n --slurpfile m "$MANIFEST" --slurpfile rb "$OUT/readback.json" --slurpfile logs "$OUT/roles-logs-final.json" \
    --slurpfile r <(jq -s . "$OUT"/receipt-{1,2,3,4,5,6,7,8,9,10,11}.json) \
    --arg hash "$hash" --arg forge "$(forge --version | head -1)" --arg label "$RECORD_LABEL" '
    {
      label: $label,
      network: $m[0].network, chainId: $m[0].chainId,
      build: {commit: $m[0].commit, forge: $forge, solc: "0.8.28"},
      manifestHash: $m[0].manifestHash,
      deployment: {safe: $m[0].predictedSafe, roles: $m[0].predictedRoles, owner: $m[0].owner, agent: $m[0].agent},
      parameters: ($m[0].preset + {permit2Expiry: $m[0].permit2Expiry}),
      transactions: [$r[0] | to_entries[] | {
        step: (.key + 1), hash: .value.transactionHash, status: .value.status,
        blockNumber: .value.blockNumber, blockHash: .value.blockHash, gasUsed: .value.gasUsed,
        effectiveGasPrice: .value.effectiveGasPrice, l1Fee: (.value.l1Fee // null)}],
      permissionEvidence: [$logs[0].logs[] | {emitter: .address, transactionHash, logIndex, blockNumber, topic0: .topics[0]}],
      readBack: ($rb[0] + {blockHash: $hash})
    }' > "$record"
  say ""
  say "read-back at block $block ($hash): passed. Record: $record"
}

need_tools() { for t in forge cast jq curl; do command -v "$t" >/dev/null || die "$t not found"; done; }

# load_manifest FILE OUTDIR: copy the manifest into OUTDIR as a read-only file, check that the
# copy rebuilds byte for byte from its inputs, and load every transaction field into memory. From
# here on the launcher sends only those in-memory fields; the original file is not read again.
load_manifest() {
  local src=$1 dir=$2 k
  [ -f "$src" ] || die "manifest not found: $src"
  mkdir -p "$dir"
  MANIFEST_SRC=$src
  MANIFEST=$dir/frozen-manifest.json
  rm -f "$MANIFEST"; cp "$src" "$MANIFEST"; chmod 400 "$MANIFEST"
  MANIFEST_SHA=$(sha256sum "$MANIFEST" | cut -d' ' -f1)
  SAFE=$(mf .predictedSafe); ROLES=$(mf .predictedRoles)
  OWNER=$(mf .owner); AGENT=$(mf .agent); MAX_FEE=$(mf .maxFeePerGasWei)
  MANIFEST_HASH=$(mf .manifestHash)
  [ "$(jq '.transactions | length' "$MANIFEST")" = 11 ] || die "manifest: eleven transactions expected"
  TX_TO=(); TX_VALUE=(); TX_GAS=(); TX_DATA=()
  for k in $(seq 0 10); do
    TX_TO+=("$(mf ".transactions[$k].to")"); TX_VALUE+=("$(mf ".transactions[$k].valueWei")")
    TX_GAS+=("$(mf ".transactions[$k].gasLimit")"); TX_DATA+=("$(mf ".transactions[$k].data")")
  done
  ROLES_FROM_BLOCK=""
}

# verify_record RPC RECORD DIR: historical verification of a deployment record. Everything is read
# at the record's read-back block, whose hash must equal the recorded one; every recorded
# transaction must be the manifest's (sender, destination, value, calldata) and mined with status
# 1 in the recorded block; the Safe transactions (steps 3 to 9) must each carry one ExecutionSuccess
# from the Safe and no ExecutionFailure. Current state is not judged here: that is the inspector's (#10).
verify_record() {
  local rpc=$1 record=$2 dir=$3 block bhash k h tx
  mkdir -p "$dir"
  [ "$(lc "$(jq -r .manifestHash "$record")")" = "$(lc "$MANIFEST_HASH")" ] || die "verify: record and manifest have different hashes"
  block=$(jq -r .readBack.blockNumber "$record")
  bhash=$(cast block "$block" --rpc-url "$rpc" --json | jq -r .hash)
  [ "$bhash" = "$(jq -r .readBack.blockHash "$record")" ] || die "verify: block $block has hash $bhash, not the recorded one"
  for k in $(seq 0 10); do
    h=$(jq -r ".transactions[$k].hash" "$record")
    cast tx "$h" --json --rpc-url "$rpc" > "$dir/tx.json" || die "verify: no transaction $h"
    jq -e --arg from "$(lc "$OWNER")" --arg to "$(lc "${TX_TO[$k]}")" --arg data "$(lc "${TX_DATA[$k]}")" --arg value "${TX_VALUE[$k]}" '
      (.from | ascii_downcase) == $from and (.to | ascii_downcase) == $to
      and ((.input // .data) | ascii_downcase) == $data' "$dir/tx.json" >/dev/null \
      || die "verify: transaction $((k + 1)) ($h) is not the manifest's step $((k + 1)) (sender, destination or calldata)"
    [ "$(cast to-dec "$(jq -r .value "$dir/tx.json")")" = "${TX_VALUE[$k]}" ] || die "verify: value of step $((k + 1)) differs from the manifest"
    cast receipt "$h" --json --rpc-url "$rpc" > "$dir/r.json" || die "verify: no receipt for $h"
    check_receipt "$dir/r.json" || die "verify: step $((k + 1)) has status other than 1"
    # Steps 3 to 9 are Safe transactions: status 1 alone does not show the inner call succeeded.
    if [ "$k" -ge 2 ] && [ "$k" -le 8 ]; then
      check_safe_receipt "$dir/r.json" "$SAFE" \
        || die "verify: step $((k + 1)) has no ExecutionSuccess from the Safe, or has an ExecutionFailure"
    fi
    [ "$(jq -r .blockHash "$dir/r.json")" = "$(jq -r ".transactions[$k].blockHash" "$record")" ] || die "verify: step $((k + 1)) is not in the recorded block"
  done
  echo "verify: the eleven transactions are the manifest's, from the owner, status 1, in the recorded blocks; steps 3 to 9 each with one ExecutionSuccess from the Safe and no ExecutionFailure"
  ROLES_FROM_BLOCK=$(cast to-dec "$(jq -r '.transactions[1].blockNumber' "$record")")
  roles_logs "$rpc" "$ROLES_FROM_BLOCK" "$block" "$dir/roles-logs.json"
  fscript "$rpc" "$block" "gate(string,string,bool)" "$MANIFEST" "$dir/roles-logs.json" true || die "verify: Roles events differ"
  fscript "$rpc" "$block" "readback(string,string)" "$MANIFEST" "$dir/readback.json" || die "verify: read-back failed"
  jq -e --slurpfile rec "$record" '. == ($rec[0].readBack | del(.blockHash))' "$dir/readback.json" >/dev/null \
    || die "verify: the state read at block $block differs from the record"
  echo "VERIFY PASSED: historical deployment evidence at block $block ($bhash). Not a judgement of the current state."
}

# start_anvil UPSTREAM: an anvil fork on a free loopback port, and proof that the port is served
# by the process this launcher started.
start_anvil() {
  local tries=0 port listener
  for port in $(shuf -i 20000-29999 -n 20); do
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1 || break
  done
  ! lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1 || die "no free local port found"
  LOCAL="http://127.0.0.1:${port}"
  anvil --fork-url "$1" --host 127.0.0.1 --port "$port" --chain-id "$CHAIN_ID" > "$OUT/anvil.log" 2>&1 &
  ANVIL_PID=$!
  until cast chain-id --rpc-url "$LOCAL" >/dev/null 2>&1; do
    tries=$((tries + 1)); [ "$tries" -lt 60 ] || die "anvil did not start (see $OUT/anvil.log)"
    kill -0 "$ANVIL_PID" 2>/dev/null || die "anvil exited (see $OUT/anvil.log)"
    sleep 0.5
  done
  listener=$(lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | sort -u)
  [ "$listener" = "$ANVIL_PID" ] || die "port $port is not served by the anvil this launcher started (listener: ${listener:-none})"
  cast rpc anvil_nodeInfo --rpc-url "$LOCAL" >/dev/null || die "the local node is not anvil"
}

# ---- modes -----------------------------------------------------------------------------------

mode_plan() {
  local owner=${1:-} agent=${2:-}
  [[ "$owner" =~ ^0x[0-9a-fA-F]{40}$ && "$agent" =~ ^0x[0-9a-fA-F]{40}$ ]] || die "usage: --plan <owner address> <agent address>"
  [ -n "${BASE_RPC_URL:-}" ] || die "BASE_RPC_URL is not set"
  [ -z "$(git status --porcelain -- src script lib foundry.toml)" ] \
    || die "src/, script/, lib/ or foundry.toml have uncommitted changes; commit first so the manifest names a commit"
  [ "$(cast chain-id --rpc-url "$BASE_RPC_URL")" = "$CHAIN_ID" ] || die "BASE_RPC_URL does not report chain ID $CHAIN_ID"
  local now expiry commit max_fee out=${3:-deployments/base-mainnet.manifest.json}
  now=$(cast block latest --rpc-url "$BASE_RPC_URL" --json | jq -r .timestamp); now=$(cast to-dec "$now")
  expiry=$((now + EXPIRY_SECONDS))
  commit=$(git rev-parse HEAD)
  # Fee cap: three times the base fee at plan time, rounded up to 0.1 gwei, unless given.
  local base_fee; base_fee=$(cast base-fee --rpc-url "$BASE_RPC_URL")
  max_fee=${MAX_FEE_PER_GAS_WEI:-$(( (base_fee * 3 / 100000000 + 1) * 100000000 ))}
  mkdir -p "$(dirname "$out")"
  fscript "$BASE_RPC_URL" latest "plan(address,address,uint256,uint256,uint256,string,string)" \
    "$owner" "$agent" "$expiry" "$FUNDING_WEI" "$max_fee" "$commit" "$out" || die "plan failed (a pre-check stopped it)"
  echo "manifest written: $out"
  echo "base fee at plan time: $base_fee wei; fee cap in the manifest: $max_fee wei per gas"
  echo "Permit2 expiry (absolute, fixed in the manifest): $expiry ($(date -u -d "@$expiry" '+%Y-%m-%d %H:%M UTC'))"
  echo "predicted Safe:  $(jq -r .predictedSafe "$out")"
  echo "predicted Roles: $(jq -r .predictedRoles "$out")"
  echo "manifest hash:   $(jq -r .manifestHash "$out")"
}

mode_rehearse() {
  local v
  for v in $SIGNING_VARS; do
    [ -z "${!v:-}" ] || die "$v is set; a rehearsal must run without any signing key or keystore in its environment"
  done
  unset ETH_RPC_URL FOUNDRY_ETH_RPC_URL
  [ -n "${BASE_RPC_URL:-}" ] || die "BASE_RPC_URL is not set (upstream of the local fork)"
  OUT=$REHEARSAL_OUT; rm -rf "$OUT"; mkdir -p "$OUT" docs/deployments
  load_manifest "${1:-}" "$OUT"
  LOG=${2:-docs/deployments/base-mainnet-rehearsal.txt}; : > "$LOG"
  PARTIAL=$OUT/partial.json
  RECORD_LABEL="REHEARSAL on a local fork. Not a deployment; hashes and blocks exist on the local node only."

  say "Bursar #9 rehearsal on a LOCAL fork of Base. Nothing here was sent to a public network."
  say "date: $(TZ=Europe/Amsterdam date '+%Y-%m-%d %H:%M %Z')   commit: $(git rev-parse HEAD)   $(forge --version | head -1)"
  say "manifest: $MANIFEST_SRC (sent from a frozen copy loaded into memory)"
  say "manifest hash: $(mf .manifestHash)   (manifest commit $(mf .commit))"
  say "owner $OWNER   agent $AGENT"
  say "predicted Safe $SAFE   predicted Roles $ROLES"
  say "Permit2 expiry $(mf .permit2Expiry)   funding $(mf .fundingWei) wei   authorized input $(mf .preset.authorizedInputWei) wei"
  say "fee cap $(mf .maxFeePerGasWei) wei per gas   gas limits total $(mf .gasLimitTotal)   maximum L2 execution expenditure $(mf .maxL2GasSpendWei) wei"

  local real_balance fork_block
  real_balance=$(cast balance "$OWNER" --rpc-url "$BASE_RPC_URL")
  start_anvil "$BASE_RPC_URL"
  fork_block=$(cast block-number --rpc-url "$LOCAL")
  say "fork of Base at block $fork_block (latest when the rehearsal started), served on $LOCAL by the anvil this launcher started (pid $ANVIL_PID)"
  say "owner balance on Base before the fork: $real_balance wei"
  say ""
  say "== pre-checks (balance reported, not required, in a rehearsal) =="
  fscript "$LOCAL" latest "pre(string,bool)" "$MANIFEST" false || die "pre-checks failed"

  # Senders exist on the local node only: impersonated, with local-only ETH for gas and funding.
  # With --rehearse-signing the owner is not impersonated: its transactions are signed by the
  # disposable keystore through the broadcast's own mktx, hash, publish sequence.
  [ -n "$REHEARSAL_KEYSTORE" ] || cast rpc anvil_impersonateAccount "$OWNER" --rpc-url "$LOCAL" >/dev/null
  cast rpc anvil_impersonateAccount "$AGENT" --rpc-url "$LOCAL" >/dev/null
  cast rpc anvil_setBalance "$OWNER" 0xde0b6b3a7640000 --rpc-url "$LOCAL" >/dev/null
  cast rpc anvil_setBalance "$AGENT" 0x2386f26fc10000 --rpc-url "$LOCAL" >/dev/null

  FAULT=${REHEARSAL_FAULT:-}
  say ""
  say "== the eleven transactions =="
  if [ -n "$REHEARSAL_KEYSTORE" ]; then
    say "(signing rehearsal: every owner transaction is signed with a disposable local keystore,"
    say " its hash written before publication, then published; the owner is not impersonated)"
    SEND_MODE=keystore
    run_steps "$LOCAL" --keystore "$REHEARSAL_KEYSTORE/owner" --password-file "$REHEARSAL_KEYSTORE/pw"
    SEND_MODE=unlocked
    local k
    for k in $(seq 1 11); do
      [ "$(lc "$(cat "$OUT/hash-$k.txt")")" = "$(lc "$(jq -r .transactionHash "$OUT/receipt-$k.json")")" ] \
        || die "signing rehearsal: step $k: the hash written before publication is not the mined transaction's"
      [ "$(lc "$(jq -r .from "$OUT/receipt-$k.json")")" = "$(lc "$OWNER")" ] \
        || die "signing rehearsal: step $k was not sent by the keystore's address"
    done
    say "signing path: for all eleven steps the hash written before publication equals the mined transaction's, sent from $OWNER"
  else
    run_steps "$LOCAL" --unlocked --from "$OWNER"
  fi
  read_back "$LOCAL" "$OUT/record.json"

  local gas_total l2_cost
  gas_total=$(for k in $(seq 1 11); do cast to-dec "$(jq -r .gasUsed "$OUT/receipt-$k.json")"; done | paste -sd+ | bc)
  l2_cost=$(for k in $(seq 1 11); do
      echo "$(cast to-dec "$(jq -r .gasUsed "$OUT/receipt-$k.json")") * $(cast to-dec "$(jq -r .effectiveGasPrice "$OUT/receipt-$k.json")")"
    done | paste -sd+ | bc)
  say ""
  say "== cost =="
  say "gas used by the eleven transactions on the fork: $gas_total (limits total $(mf .gasLimitTotal))"
  say "estimated L2 execution fee: $l2_cost wei (fork gas use at the fork block's base fee)"
  say "maximum L2 execution expenditure: $(mf .maxL2GasSpendWei) wei (gas limits x fee cap; enforced on every send)"
  say "L1 data fee: estimated in the pre-checks above; NOT capped by this launcher"
  say "There is no strict cap on the total deployment cost; only the L2 execution part is capped."

  say ""
  say "== positive control on the fork: the agent swaps 0.01 WETH through the deployed role =="
  local usdc0 usdc1 weth1 block out_units
  fscript "$LOCAL" latest "control(string,string)" "$MANIFEST" "$OUT/control.hex" >/dev/null || die "could not build the control calldata"
  usdc0=$(cast call "$USDC" "balanceOf(address)(uint256)" "$SAFE" --rpc-url "$LOCAL" | awk '{print $1}')
  if cast send "$ROLES" "execTransactionWithRole(address,uint256,bytes,uint8,bytes32,bool)" \
      "$ROUTER" 0 "$(cat "$OUT/control.hex")" 0 "$(mf .preset.roleKey)" true \
      --unlocked --from "$AGENT" --rpc-url "$LOCAL" --json > "$OUT/control-receipt.json" 2>"$OUT/control.err" \
      && check_receipt "$OUT/control-receipt.json"; then
    block=$(cast to-dec "$(jq -r .blockNumber "$OUT/control-receipt.json")")
    usdc1=$(cast call "$USDC" "balanceOf(address)(uint256)" "$SAFE" --rpc-url "$LOCAL" | awk '{print $1}')
    weth1=$(cast call "$WETH" "balanceOf(address)(uint256)" "$SAFE" --rpc-url "$LOCAL" | awk '{print $1}')
    out_units=$((usdc1 - usdc0))
    say "result: authorized action succeeded (local block $block)"
    say "input: 0.01 WETH   output: $(echo "scale=6; $out_units / 1000000" | bc) USDC   effective price: $(echo "scale=2; $out_units / 10000" | bc) USDC per WETH"
    say "Safe WETH after: $weth1 wei   owner floor: 1000 USDC per WETH (a lower bound per hop, not slippage protection)"
    [ "$out_units" -ge 10000000 ] || die "the control returned less than the floor amount"
  else
    say "result: the control did NOT execute ($(head -c 300 "$OUT/control.err" | tr '\n' ' '))"
    die "positive control failed on the fork"
  fi

  say ""
  say ""
  say "== independent historical verification of the rehearsal record (after the control changed the state) =="
  verify_record "$LOCAL" "$OUT/record.json" "$OUT/verify" | tee -a "$LOG"
  [ "${PIPESTATUS[0]}" -eq 0 ] || die "historical verification of the rehearsal record failed"
  # Negative control of the verification: a record whose steps 4 and 5 are swapped must fail.
  jq '.transactions[3].hash as $a | .transactions[3].hash = .transactions[4].hash | .transactions[4].hash = $a' \
    "$OUT/record.json" > "$OUT/record-swapped.json"
  if (verify_record "$LOCAL" "$OUT/record-swapped.json" "$OUT/verify-swapped") > "$OUT/verify-swapped.log" 2>&1; then
    die "verification accepted a record with two transactions swapped"
  fi
  say "negative control: a record with steps 4 and 5 swapped is refused ($(grep -o 'verify: transaction 4.*' "$OUT/verify-swapped.log" | head -1))"

  say ""
  say "REHEARSAL PASSED: pre-checks, eleven transactions with a check after each, the pre-membership gate,"
  say "the read-back, the positive control and the historical verification of the record."
  say "This is fork evidence. It authorizes nothing."
  if [ -n "$REHEARSAL_KEYSTORE" ]; then
    say "SIGNING REHEARSAL: the manifest's owner is a disposable keystore deleted at exit; this manifest"
    say "cannot be broadcast and is not the deployment manifest."
    return 0
  fi
  say ""
  say "To deploy (builder's machine only, after the builder's explicit authorization of this hash):"
  say "  DEPLOY_RPC_URL=<provider 1>  TRUSTED_BASE_RPC_URL=<provider 2>  DEPLOY_KEYSTORE_ACCOUNT=<keystore name> \\"
  say "    script/deploy-base.sh --broadcast $MANIFEST_SRC $(mf .manifestHash)"
}

mode_broadcast() {
  local src=${1:-} approved=${2:-} v host
  [[ "$approved" =~ ^0x[0-9a-fA-F]{64}$ ]] || die "usage: --broadcast <manifest> <approved manifest hash>"
  for v in PRIVATE_KEY MNEMONIC ETH_PRIVATE_KEY OWNER_PRIVATE_KEY AGENT_PRIVATE_KEY DEPLOYER_PRIVATE_KEY; do
    [ -z "${!v:-}" ] || die "$v is set; sign with an encrypted keystore (cast wallet import), not a raw key in the environment"
  done
  unset ETH_RPC_URL FOUNDRY_ETH_RPC_URL ETH_FROM
  [ -n "${DEPLOY_RPC_URL:-}" ] && [ -n "${TRUSTED_BASE_RPC_URL:-}" ] || die "DEPLOY_RPC_URL and TRUSTED_BASE_RPC_URL must both be set"
  [ -n "${DEPLOY_KEYSTORE_ACCOUNT:-}" ] || die "DEPLOY_KEYSTORE_ACCOUNT (name of the encrypted Foundry keystore) is not set"
  for v in "$DEPLOY_RPC_URL" "$TRUSTED_BASE_RPC_URL"; do
    host=$(sed -E 's|^[a-z]+://([^/:@]*@)?([^/:]+).*|\2|' <<<"$v")
    case "$host" in localhost|127.*|0.0.0.0|::1|\[::1\]) die "a loopback RPC URL is not accepted for a broadcast" ;; esac
  done
  [ "$(sed -E 's|^[a-z]+://([^/:@]*@)?([^/:]+).*|\2|' <<<"$DEPLOY_RPC_URL")" != "$(sed -E 's|^[a-z]+://([^/:@]*@)?([^/:]+).*|\2|' <<<"$TRUSTED_BASE_RPC_URL")" ] \
    || die "DEPLOY_RPC_URL and TRUSTED_BASE_RPC_URL must be two different providers"
  ! cast rpc anvil_nodeInfo --rpc-url "$DEPLOY_RPC_URL" >/dev/null 2>&1 || die "DEPLOY_RPC_URL is an anvil node"
  [ -f "$src" ] || die "manifest not found: $src"
  [ "$(lc "$(jq -r .manifestHash "$src")")" = "$(lc "$approved")" ] || die "the manifest's hash is not the approved hash"
  git diff --quiet "$(jq -r .commit "$src")" HEAD -- src script lib foundry.toml \
    || die "src/, script/, lib/ or foundry.toml differ from the manifest's commit"
  [ -z "$(git status --porcelain -- src script lib foundry.toml)" ] || die "uncommitted changes in src/, script/, lib/ or foundry.toml"
  [ ! -e deployments/base-mainnet.json ] && [ ! -e deployments/base-mainnet.partial.json ] \
    || die "a deployment record or a partial record already exists; this tool does not resume or redeploy"
  [ ! -e deployments/base-mainnet.work ] || [ -z "$(ls -A deployments/base-mainnet.work)" ] \
    || die "deployments/base-mainnet.work is not empty (an earlier run left transaction artifacts); this tool does not resume or redeploy"

  OUT=deployments/base-mainnet.work; mkdir -p "$OUT"
  load_manifest "$src" "$OUT"
  LOG=$OUT/broadcast.log; : > "$LOG"
  PARTIAL=deployments/base-mainnet.partial.json
  RECORD_LABEL="Base mainnet deployment record. Configuration evidence at the stated blocks; not a configuration match and not a role verification."

  # Two endpoints must agree on the chain ID and on one recent block.
  local a b n ha hb
  a=$(cast chain-id --rpc-url "$DEPLOY_RPC_URL"); b=$(cast chain-id --rpc-url "$TRUSTED_BASE_RPC_URL")
  [ "$a" = "$CHAIN_ID" ] && [ "$b" = "$CHAIN_ID" ] || die "chain ID: $a and $b (expected $CHAIN_ID)"
  n=$(( $(cast block-number --rpc-url "$TRUSTED_BASE_RPC_URL") - 20 ))
  ha=$(cast block "$n" --rpc-url "$DEPLOY_RPC_URL" --json | jq -r .hash)
  hb=$(cast block "$n" --rpc-url "$TRUSTED_BASE_RPC_URL" --json | jq -r .hash)
  [ -n "$ha" ] && [ "$ha" != null ] && [ "$ha" = "$hb" ] || die "the two endpoints disagree on block $n ($ha / $hb)"
  say "two endpoints agree: chain ID $CHAIN_ID, block $n = $ha (this does not authenticate either endpoint)"

  fscript "$DEPLOY_RPC_URL" latest "requireHash(string,bytes32)" "$MANIFEST" "$approved" || die "manifest check failed"
  say "== pre-checks =="
  fscript "$DEPLOY_RPC_URL" latest "pre(string,bool)" "$MANIFEST" true || die "pre-checks failed; nothing was sent"

  echo
  echo "About to send ELEVEN TRANSACTIONS ON BASE MAINNET from $OWNER."
  echo "Safe $SAFE, Roles $ROLES, agent $AGENT, funding $(mf .fundingWei) wei."
  echo "Maximum L2 execution expenditure $(mf .maxL2GasSpendWei) wei. The L1 data fee is estimated above and NOT capped."
  echo "Type the approved manifest hash to continue; anything else stops:"
  local typed; read -r typed
  [ "$(lc "$typed")" = "$(lc "$approved")" ] || die "hash not confirmed; nothing was sent"

  SECRET_DIR=$(mktemp -d); chmod 700 "$SECRET_DIR"
  local pw
  read -r -s -p "Keystore password for $DEPLOY_KEYSTORE_ACCOUNT: " pw; echo
  ( umask 077; printf '%s' "$pw" > "$SECRET_DIR/pw" ); pw=""
  local signer
  signer=$(cast wallet address --account "$DEPLOY_KEYSTORE_ACCOUNT" --password-file "$SECRET_DIR/pw") || die "could not open the keystore"
  [ "$(lc "$signer")" = "$(lc "$OWNER")" ] || die "the keystore's address is not the manifest's owner"

  say "== the eleven transactions =="
  SEND_MODE=keystore
  run_steps "$DEPLOY_RPC_URL" --account "$DEPLOY_KEYSTORE_ACCOUNT" --password-file "$SECRET_DIR/pw"
  rm -rf "$SECRET_DIR"; SECRET_DIR=""
  read_back "$TRUSTED_BASE_RPC_URL" deployments/base-mainnet.json
  say "DEPLOYED. Commit deployments/base-mainnet.json and $LOG; send both to the Claude Code session for --verify."
}

# --rehearse-signing [agent]: F3 of the builder's review of 6 Dec. Validates the broadcast's
# keystore signing sequence (cast mktx, hash recorded, cast publish, receipt) on the launcher's own
# anvil fork, with a disposable keystore created here and deleted on exit. The manifest is planned
# with that keystore's address as owner, so it is NOT the deployment manifest. --broadcast and its
# guards are unchanged. The agent defaults to a random address without a key.
mode_rehearse_signing() {
  local v agent=${1:-} owner
  for v in $SIGNING_VARS CAST_PASSWORD; do
    [ -z "${!v:-}" ] || die "$v is set; the signing rehearsal must run without any signing key or keystore in its environment"
  done
  [ -n "${BASE_RPC_URL:-}" ] || die "BASE_RPC_URL is not set (upstream of the local fork)"
  SECRET_DIR=$(mktemp -d); chmod 700 "$SECRET_DIR"
  ( umask 077; openssl rand -hex 32 > "$SECRET_DIR/pw" )
  CAST_PASSWORD=$(cat "$SECRET_DIR/pw") cast wallet new "$SECRET_DIR" owner >/dev/null \
    || die "could not create the disposable keystore"
  owner=$(cast wallet address --keystore "$SECRET_DIR/owner" --password-file "$SECRET_DIR/pw") \
    || die "could not open the disposable keystore"
  [ -n "$agent" ] || agent=0x$(cast keccak "0x$(openssl rand -hex 32)" | cut -c27-66)
  [[ "$agent" =~ ^0x[0-9a-fA-F]{40}$ ]] || die "usage: --rehearse-signing [agent address]"
  echo "disposable owner (keystore created for this run, deleted on exit): $owner"
  mode_plan "$owner" "$agent" sim-out/signing-rehearsal-manifest.json
  REHEARSAL_KEYSTORE=$SECRET_DIR
  REHEARSAL_OUT=sim-out/signing-rehearsal
  mode_rehearse sim-out/signing-rehearsal-manifest.json docs/deployments/base-mainnet-signing-rehearsal.txt
}

mode_verify() {
  local src=${1:-} record=${2:-}
  [ -f "$record" ] || die "usage: --verify <manifest> <record>"
  [ -n "${BASE_RPC_URL:-}" ] || die "BASE_RPC_URL is not set"
  OUT=sim-out/verify; rm -rf "$OUT"; mkdir -p "$OUT"
  load_manifest "$src" "$OUT"
  verify_record "$BASE_RPC_URL" "$record" "$OUT"
}

mode_selftest() {
  local d; d=$(mktemp -d); SECRET_DIR=$d
  local safe=0x00000000000000000000000000000000000000aa
  mk() { jq -n --arg s "$1" --argjson logs "$2" '{status: $s, logs: $logs}' > "$d/r.json"; }
  local ok="{\"address\":\"0x00000000000000000000000000000000000000AA\",\"topics\":[\"$T_EXECUTION_SUCCESS\"]}"
  local bad="{\"address\":\"$safe\",\"topics\":[\"$T_EXECUTION_FAILURE\"]}"
  local other="{\"address\":\"0x00000000000000000000000000000000000000bb\",\"topics\":[\"$T_EXECUTION_SUCCESS\"]}"
  mk 0x1 "[$ok]";        check_receipt "$d/r.json" && check_safe_receipt "$d/r.json" "$safe" || die "selftest: a good receipt was refused"
  mk 0x0 "[$ok]";        ! check_receipt "$d/r.json" || die "selftest: status 0 accepted"
  mk 0x1 "[]";           ! check_safe_receipt "$d/r.json" "$safe" || die "selftest: a receipt without ExecutionSuccess accepted"
  mk 0x1 "[$bad]";       ! check_safe_receipt "$d/r.json" "$safe" || die "selftest: ExecutionFailure accepted"
  mk 0x1 "[$ok,$bad]";   ! check_safe_receipt "$d/r.json" "$safe" || die "selftest: success plus failure accepted"
  mk 0x1 "[$other]";     ! check_safe_receipt "$d/r.json" "$safe" || die "selftest: ExecutionSuccess from another address accepted"
  # The frozen manifest copy: a change after validation stops the run.
  OUT=$d; echo '{"a":1}' > "$d/m.json"; MANIFEST=$d/m.json; MANIFEST_SHA=$(sha256sum "$MANIFEST" | cut -d' ' -f1)
  ( frozen_ok ) || die "selftest: an unchanged frozen copy was refused"
  echo '{"a":2}' > "$d/m.json"
  ! ( frozen_ok ) 2>/dev/null || die "selftest: a changed frozen copy was accepted"
  # A stop with a known hash but no receipt is recorded as submitted-unconfirmed, with the hash.
  MANIFEST_HASH=0xabc; PARTIAL=$d/partial.json; LOG=/dev/null
  echo 0x1111111111111111111111111111111111111111111111111111111111111111 > "$d/hash-4.txt"
  ( write_partial 4 submitted-unconfirmed "test" ) >/dev/null 2>&1 || true
  jq -e '.outcome == "submitted-unconfirmed" and .stoppedAtStep == 4 and (.transactionHashOfStoppedStep | startswith("0x1111")) and (.confirmed | length) == 0' \
    "$PARTIAL" >/dev/null || die "selftest: the partial record of an unconfirmed step is wrong"
  rm -f "$d/hash-4.txt"
  ( write_partial 1 not-submitted "test" ) >/dev/null 2>&1 || true
  jq -e '.outcome == "not-submitted" and .transactionHashOfStoppedStep == null' "$PARTIAL" >/dev/null \
    || die "selftest: the partial record of an unsubmitted step is wrong"
  echo "selftest passed: 6 receipt cases, 2 frozen-manifest cases, 2 stop-record cases"
}

need_tools
case "${1:-}" in
  --plan) shift; mode_plan "$@" ;;
  --rehearse) shift; mode_rehearse "$@" ;;
  --broadcast) shift; mode_broadcast "$@" ;;
  --verify) shift; mode_verify "$@" ;;
  --rehearse-signing) shift; mode_rehearse_signing "$@" ;;
  --selftest) mode_selftest ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
