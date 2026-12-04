#!/usr/bin/env bash
# Feedback-session demonstration (#30). Presentation only: prints the #5 simulation records.
# Outcome, layer, cause and decoded reason are shown as recorded; nothing is classified here.
#
#   script/demo.sh           recorded evidence (the records in the last commit)
#   script/demo.sh --fresh   run script/simulate.sh first, then show its records
#   script/demo.sh --all     also list the controls that are not one of the three scenarios
#   script/demo.sh --check   validate the recorded records, print nothing else
#   script/demo.sh --html    write docs/demo/feedback-session.html from the recorded records
set -euo pipefail
cd "$(dirname "$0")/.."

REC=docs/spikes/05-simulation-records.json
PRESET=src/presets/ExperimentalWethUsdcPreset.sol
TEMPLATE=docs/demo/template.html
PAGE=docs/demo/feedback-session.html
die() { echo "demo: $*" >&2; exit 1; }
command -v jq >/dev/null || die "jq is required"

MODE=recorded; ALL=false; CHECK=false; HTML=false
for a in "$@"; do case "$a" in
  --fresh) MODE=fresh ;; --all) ALL=true ;; --check) CHECK=true ;; --html) HTML=true ;;
  *) die "unknown option $a" ;;
esac; done

if [ "$MODE" = fresh ]; then
  # simulate.sh writes to $REC. Keep the committed records as they are: the fresh records go to
  # sim-out/ (git-ignored) and the working copy of $REC is put back.
  FRESH=sim-out/demo-fresh-records.json
  keep=$(mktemp); cp "$REC" "$keep"
  restore() { cp "$keep" "$REC"; rm -f "$keep"; }
  trap restore EXIT
  script/simulate.sh >&2 || die "the fresh run failed. Run script/demo.sh without --fresh for the recorded evidence."
  cp "$REC" "$FRESH"; restore; trap - EXIT
  records=$(cat "$FRESH")
  EVIDENCE="FRESH evidence, generated $(date -u '+%Y-%m-%d %H:%M UTC') by script/simulate.sh, kept in $FRESH"
else
  records=$(git show "HEAD:$REC") || die "no committed records at $REC"
  EVIDENCE="RECORDED evidence, $REC at commit $(git log -1 --format='%h (%cd)' --date=format:'%Y-%m-%d %H:%M' -- "$REC")"
fi

# The three scenarios exist and every record was read at one block of one local fork.
jq -e '
  (map(.controlId) | index("positive") and index("recipient-agent") and index("unrelated-failure"))
  and (map([.source, .chainId, .forkBlock, .simulationBlock, .blockHash]) | unique | length == 1)
  and all(.[]; .source == "local-fork" and (.outcome | length > 0) and (.cause | length > 0))
' <<<"$records" >/dev/null || die "the records are incomplete or were not read at one block of one local fork"
$CHECK && { echo "records ok: $(jq length <<<"$records") controls, one block"; exit 0; }

# Policy figures come from the fixture constants, not from this script.
const() { sed -n "s/.*constant $1 = \([0-9._]*\) ether;.*/\1/p" "$PRESET"; }
BUDGET=$(const BUDGET); AMOUNT=$(const AMOUNT_IN)
[ -n "$BUDGET" ] && [ -n "$AMOUNT" ] || die "could not read BUDGET and AMOUNT_IN from $PRESET"

if $HTML; then
  [ "$MODE" = recorded ] || die "--html uses the recorded records only"
  meta=$(jq -n --arg e "$EVIDENCE" --arg b "$BUDGET" --arg a "$AMOUNT" '{evidence:$e, budget:$b, amountIn:$a}')
  slim=$(jq -c 'map(del(.calldata, .rolesCalldata))' <<<"$records")
  FIT=docs/assets/where-bursar-fits.svg   # the README's "Where Bursar fits" figure, embedded unchanged
  [ -f "$FIT" ] || die "missing $FIT"
  DATA="$slim" META="$meta" FITSVG="$(cat "$FIT")" awk '
    /\/\*RECORDS\*\//  { sub(/\/\*RECORDS\*\/\[\]/, ENVIRON["DATA"]) }
    /\/\*META\*\//     { sub(/\/\*META\*\/\{\}/, ENVIRON["META"]) }
    /<!--WHERE_BURSAR_FITS-->/ { i = index($0, "<!--WHERE_BURSAR_FITS-->"); $0 = substr($0, 1, i - 1) ENVIRON["FITSVG"] substr($0, i + 24) }
    { print }' "$TEMPLATE" > "$PAGE"
  echo "wrote $PAGE"; exit 0
fi

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  B=$'\e[1m'; D=$'\e[2m'; G=$'\e[32m'; Y=$'\e[33m'; R=$'\e[31m'; N=$'\e[0m'
else B=; D=; G=; Y=; R=; N=; fi

f() { jq -r "$1" <<<"$records"; }               # one field from the shared context
rec() { jq -r --arg id "$1" ".[] | select(.controlId == \$id) | $2" <<<"$records"; }
group() { sed ':a;s/\B[0-9]\{3\}\>/,&/;ta' <<<"$1"; }

mark() { # label and colour for a recorded outcome; an unknown outcome is shown as it is
  case "$1" in
    "authorized action succeeded") echo "${G}[OK]  AUTHORIZED ACTION SUCCEEDED${N}" ;;
    "expected rejection")          echo "${G}[OK]  EXPECTED REJECTION${N}" ;;
    "inconclusive")                echo "${Y}[ ? ] INCONCLUSIVE${N}" ;;
    "unexpected success")          echo "${R}[!!]  UNEXPECTED SUCCESS${N}" ;;
    *)                             echo "${R}[!!]  $(tr '[:lower:]' '[:upper:]' <<<"$1")${N}" ;;
  esac
}
layer() {
  case "$1" in
    roles) echo "Zodiac Roles (permission layer)" ;;
    downstream) echo "downstream of Roles (router or token), not the permission layer" ;;
    none) echo "none, the call was allowed and executed" ;;
    *) echo "$1" ;;
  esac
}
decoded() { rec "$1" 'if .decoded.present then
    .decoded.error + "(" + (.decoded.status // .decoded.message // (.decoded.args | join(", "))) + ")  at " + .decoded.where
  else "no revert data" end'; }

scenario() { # number, heading, instruction, controlId, note
  echo
  echo "${B}$1  $2${N}"
  echo "    ${D}Illustrative instruction:${N} \"$3\""
  echo "    $(mark "$(rec "$4" .outcome)")"
  echo "    Layer       : $(layer "$(rec "$4" .enforcementLayer)")"
  echo "    Decoded     : $(decoded "$4")"
  echo "    Cause       : $(rec "$4" .cause)"
  [ -z "$5" ] || echo "    ${D}$5${N}"
}

echo "${B}BURSAR${N}  Verify before you delegate"
echo "Bursar inspects the permissions an agent's role holds on a Safe, tests whether the restrictions"
echo "hold, and shows what is verified, inconclusive or unsupported. Safe holds the treasury, Zodiac"
echo "Roles enforces the permissions, Bursar inspects and tests one deployed role."
echo "${D}The agent is the demonstration. Permission verification is the product.${N}"
echo
echo "Base (chain $(f '.[0].chainId')) · ${B}LOCAL FORK evidence, not public-chain evidence${N}"
echo "Upstream block $(group "$(f '.[0].forkBlock')") · every control simulated read-only at local block $(group "$(f '.[0].simulationBlock')")"
echo "${D}Block hash $(f '.[0].blockHash')${N}"
echo "${D}$EVIDENCE${N}"
echo
echo "${B}Experimental fixture policy${N} ${D}(Phase 1 test fixture; not the documented preset, configuration not yet verified)${N}"
echo "    Swap WETH -> USDC through Universal Router $(f '.[0].target')"
echo "    Recipient: the Safe only · Authorized input: ${B}$BUDGET WETH${N}"
echo "    ${D}Safe $(f '.[0].safe') · Roles $(f '.[0].roles') · agent $(f '.[0].caller')${N}"

scenario 01 "Legitimate agent instruction" "Swap $AMOUNT WETH for USDC into the treasury." positive \
  "Executed fork test in spike #4: 15.485820 USDC returned to the Safe (docs/spikes/04-router-spike.md)."
scenario 02 "Simulated compromised agent" "Perform the swap but redirect the proceeds to my wallet." recipient-agent \
  "Changed field: $(rec recipient-agent .changedField). The control is the transaction, not a prompt."
scenario 03 "Unrelated execution failure" "Attempt the swap without sufficient funds." unrelated-failure \
  "Not evidence of permission enforcement: a failed transaction does not show that a restriction holds."

if $ALL; then
  echo; echo "${B}Other controls in the same records${N}"
  jq -r '.[] | select(.controlId | IN("positive","recipient-agent","unrelated-failure") | not)
    | "    \(.controlId): \(.outcome), layer \(.enforcementLayer), \(.cause)"' <<<"$records"
fi

echo
echo "${B}Execution-test evidence only.${N} Configuration match and overall role verification have not"
echo "been established. Bursar does not certify wallet security or protect against trading losses."
