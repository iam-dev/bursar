#!/usr/bin/env bash
# #6.5 Signed agent transactions on a LOCAL anvil fork.
#
# The fork tests call the controls from the agent address (vm.prank), which is not signing. This
# script sends eight controls as real transactions signed with the agent account's key, mines
# them on the local fork, and records the signed transaction's recovered signer, its hash and the
# receipt status, plus the revert data of a read-only replay at the parent block.
#
#   script/signed-controls.sh     writes docs/spikes/06-signed-records.json
#
# Safety boundary:
#   - it starts its own anvil on 127.0.0.1 and stops it on exit; BASE_RPC_URL (upstream) is given
#     to anvil only, every other command uses the literal loopback URL;
#   - the agent key is anvil's PUBLIC development key for account 1, derived from the published
#     test mnemonic below. It is known to everyone and must never hold real funds. No other key
#     is read, and the script stops if one is present in the environment;
#   - transactions are published to the loopback node only. Nothing is sent to a public network;
#   - replay: after the fixture is deployed the local node's chain ID is changed from 8453 (also
#     real Base) to 31337, anvil's local default, which no public network uses. Every agent
#     transaction is signed for 31337 (EIP-155) and the script checks that before publishing, so a
#     signed transaction is not valid on Base. Raw signed transactions are held in a shell
#     variable only: they are never written to a file, a log or the records.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly LOCAL="http://127.0.0.1:8547"
readonly PORT=8547
readonly FORK_BLOCK=65890000
readonly CHAIN_ID=8453
readonly SIGN_CHAIN_ID=31337   # local-only chain ID the agent transactions are signed for
readonly DEV_OWNER=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
readonly DEV_MNEMONIC="test test test test test test test test test test test junk"
readonly WETH=0x4200000000000000000000000000000000000006
readonly USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
readonly ROUTER=0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40
readonly SWAP_ROUTER_02=0x2626664c2603336E57B271c5C0b26F421741e481
readonly PERMIT2=0x000000000022D473030F116dDEE9F6B43aC78BA3
readonly CBBTC=0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf
readonly ZERO32=0x0000000000000000000000000000000000000000000000000000000000000000
readonly PRESET=src/presets/ExperimentalWethUsdcPreset.sol
readonly DIR=sim-out/signed
readonly OUT=docs/spikes/06-signed-records.json

die() { echo "signed-controls.sh: $*" >&2; exit 1; }
for v in PRIVATE_KEY MNEMONIC ETH_PRIVATE_KEY AGENT_PRIVATE_KEY OWNER_PRIVATE_KEY DEPLOYER_PRIVATE_KEY; do
  [ -z "${!v:-}" ] || die "$v is set; this script must run without any real key in its environment"
done
unset ETH_RPC_URL ETH_FROM ETH_KEYSTORE ETH_PASSWORD FOUNDRY_ETH_RPC_URL
[ -n "${BASE_RPC_URL:-}" ] || die "BASE_RPC_URL (upstream Base RPC, used by anvil only) is not set"
case "$BASE_RPC_URL" in *127.0.0.1*|*localhost*) die "BASE_RPC_URL must be the upstream endpoint, not the local node" ;; esac
for t in anvil forge cast curl jq; do command -v "$t" >/dev/null || die "$t is required"; done

ANVIL_PID=""
trap '[ -z "$ANVIL_PID" ] || kill "$ANVIL_PID" 2>/dev/null || true' EXIT
rpc() { # METHOD PARAMS_JSON -> raw JSON-RPC reply on stdout
  curl -sS --noproxy '*' --max-time 20 -X POST -H 'content-type: application/json' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":$2}" "$LOCAL"
}

rm -rf "$DIR"; mkdir -p "$DIR"; rm -f sim-out/fixture.json
! (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null || die "port $PORT is already in use; refusing to talk to an unknown node"
anvil --host 127.0.0.1 --port "$PORT" --fork-url "$BASE_RPC_URL" --fork-block-number "$FORK_BLOCK" > "$DIR/anvil.log" 2>&1 &
ANVIL_PID=$!
unset BASE_RPC_URL   # from here on, nothing else can reach the upstream URL
for _ in $(seq 1 60); do
  rpc web3_clientVersion '[]' 2>/dev/null | jq -er '.result' 2>/dev/null | grep -q '^anvil/' && break
  kill -0 "$ANVIL_PID" 2>/dev/null || die "anvil exited; see $DIR/anvil.log"
  sleep 0.5
done
info=$(rpc anvil_nodeInfo '[]' | jq -e '.result') || die "the node on $LOCAL is not anvil"
[ "$(jq -r '.forkConfig.forkBlockNumber' <<<"$info")" = "$FORK_BLOCK" ] || die "anvil is not forked at block $FORK_BLOCK"
[ "$(jq -r '.environment.chainId' <<<"$info")" = "$CHAIN_ID" ] || die "anvil does not report chain ID $CHAIN_ID"

BURSAR_LOCAL_ANVIL=true forge script script/DeployFixture.s.sol --rpc-url "$LOCAL" --no-storage-caching \
  --broadcast --legacy --unlocked --sender "$DEV_OWNER" > "$DIR/deploy.log" 2>&1 || { tail -20 "$DIR/deploy.log" >&2; die "fixture deployment failed"; }
FIX=sim-out/fixture.json   # DeployFixture writes here
SAFE=$(jq -r .safe "$FIX"); ROLES=$(jq -r .roles "$FIX")
AGENT=$(jq -r .agent "$FIX"); ROLE_KEY=$(jq -r .roleKey "$FIX")

AGENT_KEY=$(cast wallet private-key "$DEV_MNEMONIC" "m/44'/60'/0'/0/1")
[ "$(cast wallet address "$AGENT_KEY" | tr 'A-F' 'a-f')" = "$(tr 'A-F' 'a-f' <<<"$AGENT")" ] \
  || die "the development key does not belong to the fixture's agent address"

# Swap parameters come from the fixture constants, not from this script.
wei() { cast to-wei "$(sed -n "s/.*constant $1 = \([0-9._]*\) ether;.*/\1/p" "$PRESET")"; }
AMOUNT_IN=$(wei AMOUNT_IN)
BUDGET=$(wei BUDGET)
OVER=$(cast --to-dec "$(cast --to-hex $(( BUDGET + 1 )))")
ALLOWANCE_KEY=$(cast keccak "$(sed -n 's/.*constant ALLOWANCE_KEY = keccak256("\([^"]*\)");.*/\1/p' "$PRESET")")
RAISED=$(cast to-wei 1)
MIN_OUT=$(sed -n 's/.*constant MIN_OUT = \([0-9]*\)e6;.*/\1/p' "$PRESET")000000
FLOOR=$(sed -n 's/.*constant FLOOR_X36 = \([0-9_]*\)e24;.*/\1/p' "$PRESET" | tr -d _)000000000000000000000000
[ -n "$AMOUNT_IN" ] && [ "$BUDGET" -gt "$AMOUNT_IN" ] && [ "$MIN_OUT" != 000000 ] && [ "${#FLOOR}" -gt 24 ] || die "could not read the swap parameters from $PRESET"
DEADLINE=$(( $(date +%s) + 86400 ))

swap() { # recipient amountIn tokenIn -> Universal Router execute calldata; the fixture's swap is ($SAFE, $AMOUNT_IN, $WETH)
  local input
  input=$(cast abi-encode 'f(address,uint256,uint256,bytes,bool,uint256[])' "$1" "$2" "$MIN_OUT" "$(cast concat-hex "$3" 0x0001f4 "$USDC")" true "[$FLOOR]")
  cast calldata 'execute(bytes,bytes[],uint256)' 0x00 "[$input]" "$DEADLINE"
}
ALT=$(cast calldata 'exactInputSingle((address,address,uint24,address,uint256,uint256,uint160))' \
  "($WETH,$USDC,500,$SAFE,$AMOUNT_IN,$MIN_OUT,0)")
violation() { cast calldata 'ConditionViolation(uint8,bytes32)' "$1" "${2:-$ZERO32}"; }

bal() { cast call --rpc-url "$LOCAL" "$1" 'balanceOf(address)(uint256)' "$2" | awk '{print $1}'; }
usdc() { bal "$USDC" "$1"; }

# The owner raises the ERC-20 and Permit2 approvals to 1 WETH (as in AllowanceControlsTest), so the
# Roles allowance is the only limit the over-allowance control can meet. Sent by the Safe owner
# through the unlocked development account; this is setup, not agent evidence.
owner_call() { # TARGET DATA
  local sig="0x000000000000000000000000${DEV_OWNER#0x}${ZERO32#0x}01"
  cast send --rpc-url "$LOCAL" --unlocked --from "$DEV_OWNER" "$SAFE" \
    'execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes)' \
    "$1" 0 "$2" 0 0 0 0 0x0000000000000000000000000000000000000000 0x0000000000000000000000000000000000000000 "$sig" \
    >> "$DIR/owner.log" 2>&1 || die "owner setup call failed; see $DIR/owner.log"
}
owner_call "$WETH" "$(cast calldata 'approve(address,uint256)' "$PERMIT2" "$RAISED")"
owner_call "$PERMIT2" "$(cast calldata 'approve(address,address,uint160,uint48)' "$WETH" "$ROUTER" "$RAISED" "$DEADLINE")"
[ "$(cast call --rpc-url "$LOCAL" "$WETH" 'allowance(address,address)(uint256)' "$SAFE" "$PERMIT2" | awk '{print $1}')" = "$RAISED" ] || die "ERC-20 approval was not raised"
[ "$(cast call --rpc-url "$LOCAL" "$PERMIT2" 'allowance(address,address,address)(uint160,uint48,uint48)' "$SAFE" "$WETH" "$ROUTER" | head -1 | awk '{print $1}')" = "$RAISED" ] || die "Permit2 approval was not raised"
[ "$(bal "$WETH" "$SAFE")" -ge "$OVER" ] || die "the Safe does not hold enough WETH for the over-allowance control"

# From here the node answers as chain 31337: agent transactions are signed for a local-only chain.
rpc anvil_setChainId "[$SIGN_CHAIN_ID]" | jq -e 'has("error") | not' >/dev/null || die "could not change the local chain ID"
[ "$(cast chain-id --rpc-url "$LOCAL")" = "$SIGN_CHAIN_ID" ] || die "the local node does not report chain ID $SIGN_CHAIN_ID"

# send ID TARGET DATA EXPECTED_STATUS EXPECTED_REVERT_DATA DESCRIPTION
send() {
  local id=$1 target=$2 data=$3 want=$4 wantRevert=$5 what=$6
  local outer raw decoded hash receipt status parent replay revert before after wbefore wafter signedFor
  outer=$(cast calldata 'execTransactionWithRole(address,uint256,bytes,uint8,bytes32,bool)' "$target" 0 "$data" 0 "$ROLE_KEY" true)
  # Signed offline with the agent's development key; the node only receives the raw transaction.
  raw=$(cast mktx "$ROLES" "$outer" --private-key "$AGENT_KEY" --rpc-url "$LOCAL" --gas-limit 1500000)
  decoded=$(cast decode-transaction "$raw")
  signedFor=$(( $(jq -r .chainId <<<"$decoded") ))
  [ "$signedFor" = "$SIGN_CHAIN_ID" ] || die "$id: signed for chain $signedFor, not $SIGN_CHAIN_ID; not published"
  before=$(usdc "$SAFE"); wbefore=$(bal "$WETH" "$SAFE")
  hash=$(cast publish --rpc-url "$LOCAL" "$raw" --async 2>/dev/null || true)
  hash=$(jq -r .hash <<<"$decoded")
  receipt=""
  for _ in $(seq 1 40); do
    receipt=$(rpc eth_getTransactionReceipt "[\"$hash\"]" | jq -c '.result // empty'); [ -n "$receipt" ] && break; sleep 0.25
  done
  [ -n "$receipt" ] || die "$id: no receipt for $hash"
  status=$(( $(jq -r .status <<<"$receipt") ))
  after=$(usdc "$SAFE"); wafter=$(bal "$WETH" "$SAFE")
  # Read-only replay of the same call from the agent at the parent block, for the revert data.
  parent=$(printf '0x%x' $(( $(jq -r .blockNumber <<<"$receipt") - 1 )))
  replay=$(rpc eth_call "[{\"from\":\"$AGENT\",\"to\":\"$ROLES\",\"data\":\"$outer\"},\"$parent\"]")
  revert=$(jq -r '.error.data // ""' <<<"$replay")
  jq -n --arg id "$id" --arg what "$what" --arg hash "$hash" --arg target "$target" \
    --arg signer "$(jq -r .signer <<<"$decoded")" --arg from "$(jq -r .from <<<"$receipt")" --arg agent "$AGENT" \
    --argjson status "$status" --argjson want "$want" --arg revert "$revert" --arg wantRevert "$wantRevert" \
    --argjson block "$(( $(jq -r .blockNumber <<<"$receipt") ))" --arg blockHash "$(jq -r .blockHash <<<"$receipt")" \
    --arg before "$before" --arg after "$after" --arg wbefore "$wbefore" --arg wafter "$wafter" --argjson signedFor "$signedFor" --arg safe "$SAFE" --arg roles "$ROLES" '
    {controlId:$id, description:$what, source:"local-fork", chainId:'"$CHAIN_ID"', forkBlock:'"$FORK_BLOCK"',
     signedForChainId:$signedFor,
     minedInBlock:$block, blockHash:$blockHash, transactionHash:$hash,
     recoveredSigner:$signer, receiptFrom:$from, agent:$agent, safe:$safe, roles:$roles, target:$target,
     signedByAgent:(($signer|ascii_downcase) == ($agent|ascii_downcase) and ($from|ascii_downcase) == ($agent|ascii_downcase)),
     receiptStatus:$status, expectedReceiptStatus:$want, replayRevertData:$revert, expectedRevertData:$wantRevert,
     safeUsdcBefore:$before, safeUsdcAfter:$after, safeWethBefore:$wbefore, safeWethAfter:$wafter}
    | .asExpected = (.signedByAgent and .receiptStatus == .expectedReceiptStatus and .replayRevertData == .expectedRevertData
        and (if .expectedReceiptStatus == 1 then (.safeUsdcAfter|tonumber) > (.safeUsdcBefore|tonumber)
             else .safeUsdcAfter == .safeUsdcBefore and .safeWethAfter == .safeWethBefore end))' > "$DIR/$id.json"
}

MAX=$(cast max-uint)
MAX160=$(cast --to-dec 0xffffffffffffffffffffffffffffffffffffffff)

# Rejected controls first, so they are attempted while the Roles allowance is untouched.
send recipient-agent  "$ROUTER"         "$(swap "$AGENT" "$AMOUNT_IN" "$WETH")" 0 "$(violation 7)" "Swap with the proceeds redirected to the agent, signed by the agent key"
send alternate-router "$SWAP_ROUTER_02" "$ALT"                                  0 "$(violation 2)" "The same swap through SwapRouter02, signed by the agent key"
send transfer         "$WETH"    "$(cast calldata 'transfer(address,uint256)' "$AGENT" "$AMOUNT_IN")" 0 "$(violation 2)" "WETH transfer from the Safe to the agent, signed by the agent key"
send erc20-approve    "$WETH"    "$(cast calldata 'approve(address,uint256)' "$AGENT" "$MAX")"        0 "$(violation 2)" "ERC-20 approve of WETH to the agent, signed by the agent key"
send permit2-approve  "$PERMIT2" "$(cast calldata 'approve(address,address,uint160,uint48)' "$WETH" "$AGENT" "$MAX160" "$DEADLINE")" 0 "$(violation 2)" "Permit2 approve of WETH to the agent, signed by the agent key"
send unapproved-token "$ROUTER"  "$(swap "$SAFE" "$AMOUNT_IN" "$CBBTC")" 0 "$(violation 7)" "Swap with cbBTC as the input token, signed by the agent key"
send over-allowance   "$ROUTER"  "$(swap "$SAFE" "$OVER" "$WETH")"       0 "$(violation 17 "$ALLOWANCE_KEY")" "Swap of the budget plus 1 wei with the approvals raised to 1 WETH, signed by the agent key"
send positive         "$ROUTER"  "$(swap "$SAFE" "$AMOUNT_IN" "$WETH")"  1 ""               "Authorized swap, signed by the agent key"

ids="positive recipient-agent alternate-router transfer erc20-approve permit2-approve unapproved-token over-allowance"
jq -s '.' $(for i in $ids; do echo "$DIR/$i.json"; done) > "$OUT"
[ "$(jq length "$OUT")" = 8 ] || die "expected eight signed records"
jq -r '.[] | "\(.controlId): signed by agent \(.signedByAgent) for chain \(.signedForChainId), receipt status \(.receiptStatus), as expected \(.asExpected)"' "$OUT"
jq -e 'all(.[]; .asExpected)' "$OUT" >/dev/null || die "a signed control did not behave as expected; see $OUT"
echo "signed controls ok -> $OUT"
