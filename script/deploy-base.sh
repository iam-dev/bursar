#!/usr/bin/env bash
# #9 Deployment of the demo Safe and its Roles module on Base (docs/specs/09-deploy-base.md).
#
#   script/deploy-base.sh --plan <owner> <agent> [out]      read-only: write the manifest, print its hash
#   script/deploy-base.sh --rehearse <manifest> [log]       local anvil fork: all eleven transactions,
#                                                           every check, then the positive control
#   script/deploy-base.sh --broadcast <manifest> <hash>     Base mainnet, builder's machine only
#   script/deploy-base.sh --verify <manifest> <record>      read-only: repeat the read-back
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
readonly LOCAL_PORT=8547
readonly LOCAL="http://127.0.0.1:${LOCAL_PORT}"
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
FAULT_STEP=""
ANVIL_PID=""
SECRET_DIR=""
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

# write_partial STEP REASON: what was confirmed before a stop. No recovery is attempted.
write_partial() {
  local n=$1 reason=$2 files=()
  local k
  for k in $(seq 1 11); do [ -f "$OUT/receipt-$k.json" ] && files+=("$OUT/receipt-$k.json"); done
  if [ "${#files[@]}" -gt 0 ]; then
    jq -s --arg reason "$reason" --argjson step "$n" --arg hash "$(mf .manifestHash)" \
      '{manifestHash: $hash, stoppedAtStep: $step, reason: $reason, confirmed: .}' "${files[@]}" > "$PARTIAL"
  fi
  say ""
  say "STOPPED at step $n: $reason"
  say "Steps confirmed before the stop: ${#files[@]}. Nothing more was sent."
  [ "${#files[@]}" -eq 0 ] || say "Receipts kept in $PARTIAL"
  say "No recovery is attempted. Do not rerun: an owner call must not be repeated without the builder's decision."
  exit 1
}

# run_steps RPC SEND_FLAGS...: the eleven transactions of the manifest, one at a time, each
# followed by its receipt checks and the state check at the block it was mined in.
run_steps() {
  local rpc=$1; shift
  local n to value gas data block
  for n in $(seq 1 11); do
    to=$(mf ".transactions[$((n - 1))].to")
    value=$(mf ".transactions[$((n - 1))].valueWei")
    gas=$(mf ".transactions[$((n - 1))].gasLimit")
    data=$(mf ".transactions[$((n - 1))].data")
    say ""
    say "step $n/11  to $to  value $value wei  gas limit $gas"
    if ! cast send "$to" "$data" --value "$value" --gas-limit "$gas" --gas-price "$MAX_FEE" \
        --priority-gas-price "$PRIORITY_FEE_WEI" --rpc-url "$rpc" --json "$@" > "$OUT/receipt-$n.tmp" 2>"$OUT/send-$n.err"; then
      rm -f "$OUT/receipt-$n.tmp"
      write_partial "$n" "the transaction was not confirmed ($(head -c 300 "$OUT/send-$n.err" | tr '\n' ' '))"
    fi
    mv "$OUT/receipt-$n.tmp" "$OUT/receipt-$n.json"
    block=$(cast to-dec "$(jq -r .blockNumber "$OUT/receipt-$n.json")")
    say "  hash $(jq -r .transactionHash "$OUT/receipt-$n.json")  block $block  gas used $(cast to-dec "$(jq -r .gasUsed "$OUT/receipt-$n.json")")"
    check_receipt "$OUT/receipt-$n.json" || write_partial "$n" "receipt status is not 1"
    if [ "$n" -ge 3 ] && [ "$n" -le 9 ]; then
      check_safe_receipt "$OUT/receipt-$n.json" "$SAFE" \
        || write_partial "$n" "no ExecutionSuccess from the Safe, or an ExecutionFailure, in the receipt"
      say "  ExecutionSuccess from the Safe: yes; ExecutionFailure: none"
    fi
    [ "$n" -ne 2 ] || ROLES_FROM_BLOCK=$block
    # Rehearsal only: REHEARSAL_FAULT_STEP=n gives the agent code after step n, so that the
    # stop-and-keep-receipts path can be exercised on the local fork.
    if [ "$FAULT_STEP" = "$n" ]; then
      cast rpc anvil_setCode "$AGENT" 0x00 --rpc-url "$rpc" >/dev/null
      cast rpc anvil_mine --rpc-url "$rpc" >/dev/null
      block=$((block + 1))
      say "  (rehearsal fault injected: the agent address now has code)"
    fi
    fscript "$rpc" "$block" "check(string,uint256)" "$MANIFEST" "$n" \
      || write_partial "$n" "state check failed after the transaction"
    if [ "$n" -eq 8 ] || [ "$n" -eq 9 ]; then
      roles_logs "$rpc" "$ROLES_FROM_BLOCK" "$block" "$OUT/roles-logs-$n.json"
      fscript "$rpc" "$block" "gate(string,string,bool)" "$MANIFEST" "$OUT/roles-logs-$n.json" "$([ "$n" -eq 9 ] && echo true || echo false)" \
        || write_partial "$n" "$([ "$n" -eq 8 ] && echo "pre-membership gate failed; membership was NOT assigned" || echo "Roles events after membership are not the expected ones")"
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

load_manifest() {
  MANIFEST=$1
  [ -f "$MANIFEST" ] || die "manifest not found: $MANIFEST"
  SAFE=$(mf .predictedSafe); ROLES=$(mf .predictedRoles)
  OWNER=$(mf .owner); AGENT=$(mf .agent); MAX_FEE=$(mf .maxFeePerGasWei)
  ROLES_FROM_BLOCK=""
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
  load_manifest "${1:-}"
  OUT=sim-out/rehearsal; rm -rf "$OUT"; mkdir -p "$OUT" docs/deployments
  LOG=${2:-docs/deployments/base-mainnet-rehearsal.txt}; : > "$LOG"
  PARTIAL=$OUT/partial.json
  RECORD_LABEL="REHEARSAL on a local fork. Not a deployment; hashes and blocks exist on the local node only."

  say "Bursar #9 rehearsal on a LOCAL fork of Base. Nothing here was sent to a public network."
  say "date: $(TZ=Europe/Amsterdam date '+%Y-%m-%d %H:%M %Z')   commit: $(git rev-parse HEAD)   $(forge --version | head -1)"
  say "manifest: $MANIFEST"
  say "manifest hash: $(mf .manifestHash)   (manifest commit $(mf .commit))"
  say "owner $OWNER   agent $AGENT"
  say "predicted Safe $SAFE   predicted Roles $ROLES"
  say "Permit2 expiry $(mf .permit2Expiry)   funding $(mf .fundingWei) wei   authorized input $(mf .preset.authorizedInputWei) wei"
  say "fee cap $(mf .maxFeePerGasWei) wei per gas   gas limits total $(mf .gasLimitTotal)   maximum L2 gas spend $(mf .maxL2GasSpendWei) wei"

  local real_balance fork_block
  real_balance=$(cast balance "$OWNER" --rpc-url "$BASE_RPC_URL")
  anvil --fork-url "$BASE_RPC_URL" --port "$LOCAL_PORT" --chain-id "$CHAIN_ID" > "$OUT/anvil.log" 2>&1 &
  ANVIL_PID=$!
  local tries=0
  until cast chain-id --rpc-url "$LOCAL" >/dev/null 2>&1; do
    tries=$((tries + 1)); [ "$tries" -lt 60 ] || die "anvil did not start (see $OUT/anvil.log)"
    kill -0 "$ANVIL_PID" 2>/dev/null || die "anvil exited (see $OUT/anvil.log)"
    sleep 0.5
  done
  cast rpc anvil_nodeInfo --rpc-url "$LOCAL" >/dev/null || die "the local node is not anvil"
  fork_block=$(cast block-number --rpc-url "$LOCAL")
  say "fork of Base at block $fork_block (latest when the rehearsal started)"
  say "owner balance on Base before the fork: $real_balance wei"
  say ""
  say "== pre-checks (balance reported, not required, in a rehearsal) =="
  fscript "$LOCAL" latest "pre(string,bool)" "$MANIFEST" false || die "pre-checks failed"

  # Senders exist on the local node only: impersonated, with local-only ETH for gas and funding.
  cast rpc anvil_impersonateAccount "$OWNER" --rpc-url "$LOCAL" >/dev/null
  cast rpc anvil_impersonateAccount "$AGENT" --rpc-url "$LOCAL" >/dev/null
  cast rpc anvil_setBalance "$OWNER" 0xde0b6b3a7640000 --rpc-url "$LOCAL" >/dev/null
  cast rpc anvil_setBalance "$AGENT" 0x2386f26fc10000 --rpc-url "$LOCAL" >/dev/null

  FAULT_STEP=${REHEARSAL_FAULT_STEP:-}
  say ""
  say "== the eleven transactions =="
  run_steps "$LOCAL" --unlocked --from "$OWNER"
  read_back "$LOCAL" "$OUT/record.json"

  local gas_total l2_cost
  gas_total=$(for k in $(seq 1 11); do cast to-dec "$(jq -r .gasUsed "$OUT/receipt-$k.json")"; done | paste -sd+ | bc)
  l2_cost=$(for k in $(seq 1 11); do
      echo "$(cast to-dec "$(jq -r .gasUsed "$OUT/receipt-$k.json")") * $(cast to-dec "$(jq -r .effectiveGasPrice "$OUT/receipt-$k.json")")"
    done | paste -sd+ | bc)
  say ""
  say "== cost =="
  say "gas used by the eleven transactions on the fork: $gas_total (limits total $(mf .gasLimitTotal))"
  say "L2 fee paid on the fork: $l2_cost wei (estimate for mainnet at the fork block's gas price)"
  say "maximum authorized L2 gas spend: $(mf .maxL2GasSpendWei) wei; the L1 data fee is extra and estimated above"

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
  say "REHEARSAL PASSED: pre-checks, eleven transactions with a check after each, the pre-membership gate,"
  say "the read-back and the positive control. This is fork evidence. It authorizes nothing."
  say ""
  say "To deploy (builder's machine only, after the builder's explicit authorization of this hash):"
  say "  DEPLOY_RPC_URL=<provider 1>  TRUSTED_BASE_RPC_URL=<provider 2>  DEPLOY_KEYSTORE_ACCOUNT=<keystore name> \\"
  say "    script/deploy-base.sh --broadcast $MANIFEST $(mf .manifestHash)"
}

mode_broadcast() {
  load_manifest "${1:-}"
  local approved=${2:-} v host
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
  [ "$(lc "$(mf .manifestHash)")" = "$(lc "$approved")" ] || die "the manifest's hash is not the approved hash"
  git diff --quiet "$(mf .commit)" HEAD -- src script lib foundry.toml \
    || die "src/, script/, lib/ or foundry.toml differ from the manifest's commit $(mf .commit)"
  [ -z "$(git status --porcelain -- src script lib foundry.toml)" ] || die "uncommitted changes in src/, script/, lib/ or foundry.toml"
  [ ! -e deployments/base-mainnet.json ] && [ ! -e deployments/base-mainnet.partial.json ] \
    || die "a deployment record or a partial record already exists; this tool does not resume or redeploy"

  OUT=deployments/base-mainnet.work; mkdir -p "$OUT"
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
  echo "Safe $SAFE, Roles $ROLES, agent $AGENT, funding $(mf .fundingWei) wei, max L2 gas spend $(mf .maxL2GasSpendWei) wei."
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
  run_steps "$DEPLOY_RPC_URL" --account "$DEPLOY_KEYSTORE_ACCOUNT" --password-file "$SECRET_DIR/pw"
  rm -rf "$SECRET_DIR"; SECRET_DIR=""
  read_back "$TRUSTED_BASE_RPC_URL" deployments/base-mainnet.json
  say "DEPLOYED. Commit deployments/base-mainnet.json and $LOG; send both to the Claude Code session for --verify."
}

mode_verify() {
  load_manifest "${1:-}"
  local record=${2:-} block
  [ -f "$record" ] || die "usage: --verify <manifest> <record>"
  [ -n "${BASE_RPC_URL:-}" ] || die "BASE_RPC_URL is not set"
  [ "$(lc "$(jq -r .manifestHash "$record")")" = "$(lc "$(mf .manifestHash)")" ] || die "record and manifest have different hashes"
  OUT=sim-out/verify; rm -rf "$OUT"; mkdir -p "$OUT"
  ROLES_FROM_BLOCK=$(cast to-dec "$(jq -r '.transactions[1].blockNumber' "$record")")
  block=$(cast to-dec "$(jq -r '.transactions[10].blockNumber' "$record")")
  local head; head=$(cast block-number --rpc-url "$BASE_RPC_URL")
  echo "independent read-back through BASE_RPC_URL at block $head (Roles logs from block $ROLES_FROM_BLOCK)"
  roles_logs "$BASE_RPC_URL" "$ROLES_FROM_BLOCK" "$head" "$OUT/roles-logs.json"
  fscript "$BASE_RPC_URL" "$head" "gate(string,string,bool)" "$MANIFEST" "$OUT/roles-logs.json" true || die "Roles events differ"
  fscript "$BASE_RPC_URL" "$head" "readback(string,string)" "$MANIFEST" "$OUT/readback.json" || die "read-back failed"
  local k h
  for k in $(seq 0 10); do
    h=$(jq -r ".transactions[$k].hash" "$record")
    cast receipt "$h" --rpc-url "$BASE_RPC_URL" --json > "$OUT/r.json" || die "no receipt for $h"
    check_receipt "$OUT/r.json" || die "receipt status of $h is not 1"
    [ "$(jq -r .blockHash "$OUT/r.json")" = "$(jq -r ".transactions[$k].blockHash" "$record")" ] || die "block hash of $h differs from the record"
  done
  echo "the eleven recorded transactions exist with status 1 and the recorded block hashes"
  echo "VERIFY PASSED at block $head (recorded deployment block $block). Configuration evidence only."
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
  echo "selftest passed: 6 receipt cases"
}

need_tools
case "${1:-}" in
  --plan) shift; mode_plan "$@" ;;
  --rehearse) shift; mode_rehearse "$@" ;;
  --broadcast) shift; mode_broadcast "$@" ;;
  --verify) shift; mode_verify "$@" ;;
  --selftest) mode_selftest ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
