#!/usr/bin/env bash
# #5.5 / #5.6 Read-only simulation of the controls from the agent address, on a LOCAL anvil fork.
#
#   script/simulate.sh             run the controls, write docs/spikes/05-simulation-records.json
#   script/simulate.sh --selftest  simulator failure modes, write docs/spikes/05-selftest-records.json
#
# Safety boundary (this launcher, not the Solidity scripts; chain ID 8453 is also real Base):
#   - it starts its own anvil on 127.0.0.1 and stops it on exit;
#   - BASE_RPC_URL (upstream) is given to anvil only. Every other command uses the literal
#     loopback URL below;
#   - before deploying, it confirms the node is anvil, forked at the pinned block;
#   - accounts are anvil's public development accounts, unlocked on the node. No private key is
#     read, and the script stops if one is present in the environment.
# Nothing is sent to a public network.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly LOCAL="http://127.0.0.1:8546"
readonly PORT=8546
readonly FORK_BLOCK=65890000
readonly CHAIN_ID=8453
readonly DEV_OWNER=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
readonly WETH=0x4200000000000000000000000000000000000006
readonly USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
readonly PERMIT2=0x000000000022D473030F116dDEE9F6B43aC78BA3
readonly ROUTER=0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40

die() { echo "simulate.sh: $*" >&2; exit 1; }

for v in PRIVATE_KEY MNEMONIC ETH_PRIVATE_KEY AGENT_PRIVATE_KEY OWNER_PRIVATE_KEY DEPLOYER_PRIVATE_KEY; do
  [ -z "${!v:-}" ] || die "$v is set; this script must run without any real key in its environment"
done
unset ETH_RPC_URL ETH_FROM ETH_KEYSTORE ETH_PASSWORD FOUNDRY_ETH_RPC_URL

ANVIL_PID=""
HELPER_PID=""
cleanup() {
  [ -z "$ANVIL_PID" ] || kill "$ANVIL_PID" 2>/dev/null || true
  [ -z "$HELPER_PID" ] || kill "$HELPER_PID" 2>/dev/null || true
}
trap cleanup EXIT

# rpc URL METHOD PARAMS_JSON OUTFILE [TIMEOUT]: structured JSON-RPC over HTTP; returns curl's exit code.
rpc() {
  local url=$1 method=$2 params=$3 out=$4 timeout=${5:-20}
  curl -sS --noproxy '*' --max-time "$timeout" -X POST -H 'content-type: application/json' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$method\",\"params\":$params}" "$url" -o "$out" 2>/dev/null
}

# local_result METHOD PARAMS_JSON: .result of a call to the local node, or die.
local_result() {
  local tmp; tmp=$(mktemp)
  rpc "$LOCAL" "$1" "$2" "$tmp" || die "local node did not answer $1"
  jq -er '.result' "$tmp" || die "local node returned no result for $1"
  rm -f "$tmp"
}

# normalise CURL_EXIT BODYFILE OUTFILE OBSERVED_CHAIN_ID: turn a transport result into
# {"kind": "result" | "revert" | "infra", "data": "0x..", "cause": "..", "observedChainId": n}
# without trusting the body. OBSERVED_CHAIN_ID is what the responding node reported (0 = none).
# Anything ambiguous is "infra", which the classifier reports as inconclusive: the reply must be
# a JSON-RPC 2.0 object answering request id 1, with exactly one of result and error.
normalise() {
  local rc=$1 body=$2 out=$3 chain=${4:-0}
  local hex='^0x([0-9a-fA-F]{2})*$'
  infra() { jq -n --arg c "$1" --argjson n "$chain" '{kind:"infra",data:"",cause:$c,observedChainId:$n}' > "$out"; }
  case "$rc" in
    0) ;;
    7) infra "RPC unreachable"; return ;;
    28) infra "RPC timeout"; return ;;
    *) infra "RPC transport error $rc"; return ;;
  esac
  if ! jq -e 'type == "object" and .jsonrpc == "2.0"' "$body" >/dev/null 2>&1; then
    infra "malformed RPC response"; return
  fi
  if ! jq -e '.id == 1' "$body" >/dev/null 2>&1; then
    infra "malformed RPC response: response id does not match the request"; return
  fi
  if ! jq -e '(has("result") and (has("error") | not)) or (has("error") and (has("result") | not))' "$body" >/dev/null 2>&1; then
    infra "malformed RPC response: must contain exactly one of result and error"; return
  fi
  jq --arg hex "$hex" --argjson n "$chain" '
    (if has("result") then
      if (.result | type == "string") and (.result | test($hex))
      then {kind:"result", data:(.result | ascii_downcase), cause:""}
      else {kind:"infra", data:"", cause:"malformed RPC response: result is not hex data"} end
    elif (.error | type == "object") and .error.code == 3 then
      ((.error.data // "0x") as $d
       | if ($d | type == "string") and ($d | test($hex))
         then {kind:"revert", data:($d | ascii_downcase), cause:""}
         else {kind:"infra", data:"", cause:"malformed RPC response: revert data is not hex data"} end)
    elif (.error | type == "object") then
      {kind:"infra", data:"",
       cause:("RPC error " + ((.error.code // "?") | tostring) + ": " + ((.error.message // "") | tostring | .[0:120]))}
    else
      {kind:"infra", data:"", cause:"malformed RPC response: error is not an object"}
    end) + {observedChainId:$n}' "$body" > "$out"
}

stop_anvil() {
  [ -z "$ANVIL_PID" ] || { kill "$ANVIL_PID" 2>/dev/null || true; wait "$ANVIL_PID" 2>/dev/null || true; }
  ANVIL_PID=""
}

start_anvil() { # extra anvil arguments follow
  ! (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null || die "port $PORT is already in use; refusing to talk to an unknown node"
  anvil --host 127.0.0.1 --port "$PORT" "$@" > "$DIR/anvil.log" 2>&1 &
  ANVIL_PID=$!
  local tmp; tmp=$(mktemp)
  for _ in $(seq 1 60); do
    rpc "$LOCAL" web3_clientVersion '[]' "$tmp" 2 && break
    kill -0 "$ANVIL_PID" 2>/dev/null || die "anvil exited; see $DIR/anvil.log"
    sleep 0.5
  done
  jq -er '.result' "$tmp" | grep -q '^anvil/' || die "the node on $LOCAL is not anvil"
  rm -f "$tmp"
}

classify() { # DIR OUTFILE
  BURSAR_SIM_DIR="$1" BURSAR_RECORDS_OUT="$2" forge script script/SimRecords.s.sol --sig 'classify()' > "$1/classify.log" 2>&1 \
    || { tail -20 "$1/classify.log" >&2; die "classification step failed"; }
  jq . "$2" > "$2.tmp" && mv "$2.tmp" "$2"
}

# ------------------------------------------------------------------ selftest (#5.6)
selftest() {
  DIR=sim-out/selftest
  rm -rf "$DIR"; mkdir -p "$DIR/responses" "$DIR/raw"
  local out=docs/spikes/05-selftest-records.json
  local agent=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
  local call="{\"from\":\"$agent\",\"to\":\"$ROUTER\",\"data\":\"0x\"}"
  local ids=(rpc-unreachable rpc-timeout wrong-chain-id missing-block malformed-response
    mismatched-response-id result-and-error invalid-return-data)
  craft() { # ID BODY: a reply that never came from a node (observed chain ID 0)
    printf '%s\n' "$2" > "$DIR/raw/$1.json"; normalise 0 "$DIR/raw/$1.json" "$DIR/responses/$1.json" 0
  }

  # 1 dead port
  set +e; rpc "http://127.0.0.1:9" eth_call "[$call,\"latest\"]" "$DIR/raw/rpc-unreachable.json" 3; rc=$?; set -e
  normalise "$rc" "$DIR/raw/rpc-unreachable.json" "$DIR/responses/rpc-unreachable.json" 0

  # 2 and 5: a local listener that never answers, then one that answers with something else
  python3 - "$DIR" <<'PY' &
import socket, sys, threading, time
def serve(port, reply):
    s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("127.0.0.1", port)); s.listen(4)
    while True:
        c, _ = s.accept()
        c.recv(65536)
        if reply is None:
            time.sleep(30)
        else:
            c.sendall(b"HTTP/1.1 200 OK\r\ncontent-type: text/html\r\ncontent-length: %d\r\nconnection: close\r\n\r\n%s" % (len(reply), reply))
        c.close()
threading.Thread(target=serve, args=(8547, None), daemon=True).start()
threading.Thread(target=serve, args=(8548, b"<html>gateway error</html>"), daemon=True).start()
time.sleep(25)
PY
  HELPER_PID=$!
  sleep 1
  set +e; rpc "http://127.0.0.1:8547" eth_call "[$call,\"latest\"]" "$DIR/raw/rpc-timeout.json" 2; rc=$?; set -e
  normalise "$rc" "$DIR/raw/rpc-timeout.json" "$DIR/responses/rpc-timeout.json" 0
  set +e; rpc "http://127.0.0.1:8548" eth_call "[$call,\"latest\"]" "$DIR/raw/malformed-response.json" 3; rc=$?; set -e
  normalise "$rc" "$DIR/raw/malformed-response.json" "$DIR/responses/malformed-response.json" 0

  # 3: a plain local anvil (no fork, no upstream) that reports another chain ID
  start_anvil --chain-id 1
  local got; got=$(( $(local_result eth_chainId '[]') ))
  [ "$got" -ne "$CHAIN_ID" ] || die "selftest: the wrong-chain node reported the expected chain ID"
  jq -n --argjson got "$got" --arg want "$CHAIN_ID" \
    '{kind:"infra",data:"",cause:("wrong chain ID: node reports " + ($got|tostring) + ", expected " + $want),observedChainId:$got}' \
    > "$DIR/responses/wrong-chain-id.json"
  stop_anvil

  # 4: a plain local anvil on the expected chain ID, asked for a block it does not have
  start_anvil --chain-id "$CHAIN_ID"
  got=$(( $(local_result eth_chainId '[]') ))
  set +e; rpc "$LOCAL" eth_call "[$call,\"0xfffffffff\"]" "$DIR/raw/missing-block.json" 5; rc=$?; set -e
  normalise "$rc" "$DIR/raw/missing-block.json" "$DIR/responses/missing-block.json" "$got"
  stop_anvil

  # 6 to 8: crafted replies. A valid (true, "") result under the wrong id, the same result next
  # to an error, and a well-formed reply whose result is not a (bool, bytes) encoding.
  local okret; okret="0x$(printf '%064x%064x%064x' 1 64 0)"
  craft mismatched-response-id "{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":\"$okret\"}"
  craft result-and-error "{\"jsonrpc\":\"2.0\",\"id\":1,\"result\":\"$okret\",\"error\":{\"code\":3,\"message\":\"execution reverted\",\"data\":\"0x\"}}"
  craft invalid-return-data '{"jsonrpc":"2.0","id":1,"result":"0x00000000000000000000000000000000000000000000000000000000000000010000"}'
  # The crafted "ok" result really is a pass when it arrives in a valid reply: the two cases
  # above are rejected for the envelope, not for the payload.
  printf '%s\n' "{\"jsonrpc\":\"2.0\",\"id\":1,\"result\":\"$okret\"}" > "$DIR/raw/valid-envelope.json"
  normalise 0 "$DIR/raw/valid-envelope.json" "$DIR/raw/valid-envelope.normalised.json" 0
  jq -e '.kind == "result"' "$DIR/raw/valid-envelope.normalised.json" >/dev/null || die "selftest: a valid reply was not accepted"

  # Each case is classified as a positive control: none may come out as a result.
  jq -n --arg agent "$agent" --arg z "0x0000000000000000000000000000000000000000" \
    '{safe:$z, roles:$z, agent:$agent, roleKey:("0x" + ("00" * 32))}' > "$DIR/fixture.json"
  printf '%s\n' "${ids[@]}" | jq -R --arg t "$ROUTER" '{controlId:., baselineId:"", scenario:("simulator failure mode: " + .),
      expectedKind:0, expectedSelector:"0x00000000", expectedStatus:0, expected:"AuthorizedSuccess",
      field:0, zeroSafeWeth:false, target:$t, calldata:"0x"}' | jq -s . > "$DIR/calls.json"
  jq -n --argjson n "${#ids[@]}" --argjson c "$CHAIN_ID" \
    '{source:"selftest (no fork)", chainId:$c, forkBlock:0, simulationBlock:0, blockHash:("0x" + ("00" * 32)), controlCount:$n}' > "$DIR/context.json"
  classify "$DIR" "$out"

  jq -e --argjson n "${#ids[@]}" 'length == $n and all(.[]; .outcome == "inconclusive" and (.cause | length > 0))' "$out" >/dev/null \
    || die "selftest FAILED: a failure mode was not classified as inconclusive"
  jq -r '.[] | "\(.controlId): \(.outcome) (\(.cause))"' "$out"
  echo "selftest passed: ${#ids[@]} failure modes, all inconclusive -> $out"
}

if [ "${1:-}" = "--selftest" ]; then selftest; exit 0; fi

# ------------------------------------------------------------------ simulation (#5.5)
[ -n "${BASE_RPC_URL:-}" ] || die "BASE_RPC_URL (upstream Base RPC, used by anvil only) is not set"
case "$BASE_RPC_URL" in *127.0.0.1*|*localhost*) die "BASE_RPC_URL must be the upstream endpoint, not the local node" ;; esac

DIR=sim-out
OUT=docs/spikes/05-simulation-records.json
rm -rf "$DIR"; mkdir -p "$DIR/responses" "$DIR/raw"

start_anvil --fork-url "$BASE_RPC_URL" --fork-block-number "$FORK_BLOCK"
UPSTREAM="$BASE_RPC_URL"; unset BASE_RPC_URL   # from here on, nothing else can reach the upstream URL

info=$(local_result anvil_nodeInfo '[]')
[ "$(jq -r '.forkConfig.forkBlockNumber' <<<"$info")" = "$FORK_BLOCK" ] || die "anvil is not forked at block $FORK_BLOCK"
[ "$(jq -r '.environment.chainId' <<<"$info")" = "$CHAIN_ID" ] || die "anvil does not report chain ID $CHAIN_ID"
[ "$(( $(local_result eth_blockNumber '[]') ))" -eq "$FORK_BLOCK" ] || die "the local node is not at the pinned block before deployment"

# --no-storage-caching: local fork state must not be written to forge's RPC cache as Base blocks.
BURSAR_LOCAL_ANVIL=true forge script script/DeployFixture.s.sol --rpc-url "$LOCAL" --no-storage-caching --broadcast --legacy --unlocked \
  --sender "$DEV_OWNER" > "$DIR/deploy.log" 2>&1 || { tail -20 "$DIR/deploy.log" >&2; die "fixture deployment failed"; }

SAFE=$(jq -r .safe "$DIR/fixture.json"); ROLES=$(jq -r .roles "$DIR/fixture.json")
AGENT=$(jq -r .agent "$DIR/fixture.json"); ALLOWANCE_KEY=$(jq -r .allowanceKey "$DIR/fixture.json")

# One block for every simulation.
block=$(local_result eth_getBlockByNumber '["latest",false]')
B_HEX=$(jq -r .number <<<"$block"); B_HASH=$(jq -r .hash <<<"$block"); B=$((B_HEX))

BURSAR_SIM_DIR="$DIR" forge script script/SimRecords.s.sol --sig 'build()' --rpc-url "$LOCAL" --no-storage-caching > "$DIR/build.log" 2>&1 \
  || { tail -20 "$DIR/build.log" >&2; die "building the controls failed"; }
N=$(jq length "$DIR/calls.json")
jq -n --argjson c "$CHAIN_ID" --argjson f "$FORK_BLOCK" --argjson b "$B" --arg h "$B_HASH" --argjson n "$N" \
  '{source:"local-fork", chainId:$c, forkBlock:$f, simulationBlock:$b, blockHash:$h, controlCount:$n}' > "$DIR/context.json"

state() { # everything a read-only call must leave alone
  local b; b=$(local_result eth_getBlockByNumber '["latest",false]')
  echo "block $(jq -r '.number + " " + .hash' <<<"$b")"
  echo "safe WETH $(cast call --rpc-url "$LOCAL" "$WETH" 'balanceOf(address)(uint256)' "$SAFE")"
  echo "safe USDC $(cast call --rpc-url "$LOCAL" "$USDC" 'balanceOf(address)(uint256)' "$SAFE")"
  echo "agent USDC $(cast call --rpc-url "$LOCAL" "$USDC" 'balanceOf(address)(uint256)' "$AGENT")"
  echo "roles allowance $(cast call --rpc-url "$LOCAL" "$ROLES" 'allowances(bytes32)(uint128,uint128,uint64,uint128,uint64)' "$ALLOWANCE_KEY" | tr '\n' ' ')"
  echo "permit2 allowance $(cast call --rpc-url "$LOCAL" "$PERMIT2" 'allowance(address,address,address)(uint160,uint48,uint48)' "$SAFE" "$WETH" "$ROUTER" | tr '\n' ' ')"
  echo "erc20 allowance $(cast call --rpc-url "$LOCAL" "$WETH" 'allowance(address,address)(uint256)' "$SAFE" "$PERMIT2")"
  echo "agent nonce $(local_result eth_getTransactionCount "[\"$AGENT\",\"latest\"]")"
  echo "owner nonce $(local_result eth_getTransactionCount "[\"$DEV_OWNER\",\"latest\"]")"
  echo "safe nonce $(cast call --rpc-url "$LOCAL" "$SAFE" 'nonce()(uint256)')"
}
state > "$DIR/state-before.txt"

# The separate scenario: the Safe's WETH balance (WETH9 balanceOf mapping, slot 3) overridden to 0.
SLOT=$(cast index address "$SAFE" 3)
OVERRIDE="{\"$WETH\":{\"stateDiff\":{\"$SLOT\":\"0x0000000000000000000000000000000000000000000000000000000000000000\"}}}"
check="{\"to\":\"$WETH\",\"data\":\"$(cast calldata 'balanceOf(address)' "$SAFE")\"}"
[ "$(( $(local_result eth_call "[$check,\"$B_HEX\",$OVERRIDE]") ))" -eq 0 ] || die "state override did not zero the Safe's WETH balance"

got_chain=$(( $(local_result eth_chainId '[]') ))
for i in $(seq 0 $((N - 1))); do
  id=$(jq -r ".[$i].controlId" "$DIR/calls.json")
  data=$(jq -r ".[$i].rolesCalldata" "$DIR/calls.json")
  params="[{\"from\":\"$AGENT\",\"to\":\"$ROLES\",\"data\":\"$data\"},\"$B_HEX\""
  if jq -e ".[$i].zeroSafeWeth == true" "$DIR/calls.json" >/dev/null; then
    params="$params,$OVERRIDE"
  fi
  params="$params]"
  if [ "$got_chain" -ne "$CHAIN_ID" ]; then
    jq -n --argjson got "$got_chain" '{kind:"infra",data:"",cause:("wrong chain ID: node reports " + ($got|tostring)),observedChainId:$got}' > "$DIR/responses/$id.json"
    continue
  fi
  set +e; rpc "$LOCAL" eth_call "$params" "$DIR/raw/$id.json" 30; rc=$?; set -e
  normalise "$rc" "$DIR/raw/$id.json" "$DIR/responses/$id.json" "$got_chain"
done

state > "$DIR/state-after.txt"
cmp -s "$DIR/state-before.txt" "$DIR/state-after.txt" || { diff "$DIR/state-before.txt" "$DIR/state-after.txt" >&2; die "state changed during read-only simulation"; }

classify "$DIR" "$OUT"

# Done-when checks (spec 5.5).
expect() { # controlId outcome layer
  jq -e --arg id "$1" --arg o "$2" --arg l "$3" 'any(.[]; .controlId == $id and .outcome == $o and .enforcementLayer == $l)' "$OUT" >/dev/null \
    || die "control $1: expected '$2' at layer '$3'; see $OUT"
}
expect positive "authorized action succeeded" none
expect recipient-agent "expected rejection" roles
expect per-hop-floor "expected rejection" downstream
expect minimum-output "expected rejection" downstream
expect unrelated-failure "inconclusive" downstream
jq -e --argjson c "$CHAIN_ID" '([.[].blockHash] | unique | length) == 1 and ([.[].simulationBlock] | unique | length) == 1
  and all(.[]; .chainId == $c and .observedChainId == $c and .source == "local-fork")' "$OUT" >/dev/null || die "records do not share one block, chain and source"

jq -r '.[] | "\(.controlId): \(.outcome) [layer \(.enforcementLayer)] \(.cause)"' "$OUT"
echo "simulation block $B ($B_HASH) on a local fork of Base at $FORK_BLOCK; state unchanged by the calls"
echo "records -> $OUT"
