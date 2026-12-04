#!/usr/bin/env bash
# Checks FEEDBACK.md (spec #18.2): every linked repository path exists, every named test exists,
# no tracking parameters, no banned wording. Prints each problem; exits non-zero if there is any.
set -euo pipefail
cd "$(dirname "$0")/.."
f=FEEDBACK.md
[ -f "$f" ] || { echo "missing: $f"; exit 1; }
fail=0

# Relative links: ](path) or ](path#Lnn), not http(s) or mailto.
while read -r p; do
  [ -e "$p" ] || { echo "missing path: $p"; fail=1; }
done < <(grep -oE '\]\([^)]+\)' "$f" | sed -E 's/^\]\(//; s/\)$//; s/#.*$//' | grep -vE '^(https?|mailto):' | sed -E 's|^\./||' | grep -v '^$' | sort -u)

# Named tests: test_*, testFuzz_*, invariant_*.
while read -r t; do
  grep -rqE "function $t\(" test || { echo "missing test: $t"; fail=1; }
done < <(grep -oE '\b(test|testFuzz|invariant)_[A-Za-z0-9_]+' "$f" | sort -u)

if grep -n 'utm_' "$f"; then echo "tracking parameter found"; fail=1; fi
if grep -niwE 'secure|guaranteed|maximum loss' "$f"; then echo "banned wording found"; fail=1; fi

[ "$fail" -eq 0 ] && echo "FEEDBACK.md checks passed"
exit "$fail"
