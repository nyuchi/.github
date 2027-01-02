#!/usr/bin/env bash
# Runs the script of all-checks-green.yml against a fake gh: a red check stops a change, and so
# does a security scan that is missing, skipped or red in a repo that scans in the merge queue.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
python3 - "$work/script.sh" <<'PY'
import sys, textwrap
text = open(".github/workflows/all-checks-green.yml").read()
open(sys.argv[1], "w").write(textwrap.dedent(text.split("        run: |\n", 1)[1]))
PY
mkdir "$work/bin"
printf '#!/bin/sh\nexit 0\n' > "$work/bin/sleep"
cat > "$work/bin/gh" <<'SH'
#!/usr/bin/env bash
case "$*" in
  *contents/*)
    case "$CALLER" in
      scans) echo "    uses: nyuchi/.github/.github/workflows/reusable-security-scan.yml@abc" ;;
      other) echo "    uses: nyuchi/.github/.github/workflows/reusable-codeql.yml@abc" ;;
      none) echo "gh: Not Found (HTTP 404)" >&2 && exit 1 ;;
      error) echo "gh: Bad Gateway (HTTP 502)" >&2 && exit 1 ;;
    esac
    ;;
  *check-runs*)
    echo "{\"id\":1,\"name\":\"lint\",\"status\":\"completed\",\"conclusion\":\"$LINT\"}"
    [ "$SCAN" = missing ] ||
      echo "{\"id\":2,\"name\":\"scan / Security scan\",\"status\":\"completed\",\"conclusion\":\"$SCAN\"}"
    ;;
esac
SH
chmod +x "$work/bin/"*

failed=0
# want: pass or stop. base: empty on a pull request.
check() {
  local want=$1 base=$2 caller=$3 scan=$4 lint=$5 got=pass
  CALLER=$caller SCAN=$scan LINT=$lint QUEUE_BASE=$base REPO=o/r SHA=abc SELF="All checks green" \
    PATH="$work/bin:$PATH" bash "$work/script.sh" > "$work/out" 2>&1 || got=stop
  if [ "$got" != "$want" ]; then
    echo "want $want, got $got: base '$base', caller $caller, scan $scan, lint $lint"
    cat "$work/out"
    failed=1
  fi
}
check pass base scans success success
check stop base scans missing success
check stop base scans skipped success
check stop base scans failure success
check stop base scans success failure
check pass base other missing success
check pass base none missing success
check stop base error success success
check pass "" scans missing success
check stop "" scans missing failure
[ "$failed" -eq 0 ] && echo "all-checks-green: 10 cases as expected"
exit "$failed"
