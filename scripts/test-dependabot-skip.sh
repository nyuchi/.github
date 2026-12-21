#!/usr/bin/env bash
# Tests for the Dependabot skip used by the release and auto-tag workflows.
# Extracts the "Skip Dependabot merges" step from reusable-trunk-release.yml
# and runs it against a fake gh and a scratch git repo. Also checks that
# reusable-auto-tag.yml and main-release.yml carry the same script, and that
# scripts/auto-release-prs.sh uses the same detection rules.
#
#   bash scripts/test-dependabot-skip.sh
#
# Needs bash, git, jq, and yq or PyYAML.

set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd -P)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

extract() {
  # Prefer PyYAML: kislyuk's yq prints a JSON-quoted string, which is not a
  # runnable script. mikefarah's yq -r is the fallback.
  if python3 -c "import yaml" >/dev/null 2>&1; then
    python3 -c "import sys, yaml; d = yaml.safe_load(open(sys.argv[1])); print($3)" "$1"
  else
    yq -r "$2" "$1"
  fi
}

trunk="$root/.github/workflows/reusable-trunk-release.yml"
autotag="$root/.github/workflows/reusable-auto-tag.yml"
mainrel="$root/.github/workflows/main-release.yml"

extract "$trunk" '.jobs.release.steps[] | select(.id == "dependabot") | .run' \
  '[s for s in d["jobs"]["release"]["steps"] if s.get("id") == "dependabot"][0]["run"]' \
  > "$work/trunk.sh"
extract "$autotag" '.jobs.tag.steps[] | select(.id == "dependabot") | .run' \
  '[s for s in d["jobs"]["tag"]["steps"] if s.get("id") == "dependabot"][0]["run"]' \
  > "$work/autotag.sh"
extract "$mainrel" '.jobs.release.steps[] | select(.id == "dependabot") | .run' \
  '[s for s in d["jobs"]["release"]["steps"] if s.get("id") == "dependabot"][0]["run"]' \
  > "$work/main.sh"
test -s "$work/trunk.sh" && test -s "$work/autotag.sh" && test -s "$work/main.sh"

fails=0
ok() { echo "ok   $1"; }
bad() {
  echo "FAIL $1"
  fails=$((fails + 1))
}

if cmp -s "$work/trunk.sh" "$work/autotag.sh" && cmp -s "$work/trunk.sh" "$work/main.sh"; then
  ok "the skip script is the same in trunk-release, auto-tag and main-release"
else
  bad "the skip script drifted between release workflows"
  diff -u "$work/trunk.sh" "$work/autotag.sh" || true
  diff -u "$work/trunk.sh" "$work/main.sh" || true
fi

# Fake gh: serve associated PRs and commit metadata from $FAKE_*.
mkdir "$work/bin"
cat > "$work/bin/gh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
jqfilter=""
url=""
while [ $# -gt 0 ]; do
  case "$1" in
    api) shift ;;
    --jq) jqfilter="$2"; shift 2 ;;
    --*) shift ;;
    *) url="$1"; shift ;;
  esac
done
body=""
status=0
case "$url" in
  */pulls)
    if [ "${FAKE_PULLS_STATUS:-0}" != 0 ]; then
      exit "$FAKE_PULLS_STATUS"
    fi
    body="${FAKE_PULLS:-[]}"
    ;;
  */commits/*)
    body="${FAKE_COMMIT:-{}}"
    ;;
  *)
    echo "unexpected gh api $url" >&2
    exit 1
    ;;
esac
if [ -n "$jqfilter" ]; then
  printf '%s\n' "$body" | jq -r "$jqfilter"
else
  printf '%s\n' "$body"
fi
exit "$status"
EOF
chmod +x "$work/bin/gh"

repo="$work/repo"
mkdir "$repo"
git -C "$repo" init -q
git -C "$repo" config user.name "Test"
git -C "$repo" config user.email "test@example.com"

commit() { # author-name, author-email, message
  git -C "$repo" -c user.name="$1" -c user.email="$2" commit -q --allow-empty -m "$3"
  git -C "$repo" rev-parse HEAD
}

human_sha="$(commit "Ada" "ada@example.com" "fix: handle empty input")"
dependabot_sha="$(commit "dependabot[bot]" "49699333+dependabot[bot]@users.noreply.github.com" \
  $'build(deps): bump foo\n\nSigned-off-by: dependabot[bot] <support@github.com>')"
merge_sha="$(commit "GitHub" "noreply@github.com" \
  $'Merge pull request #12 from nyuchi/dependabot/github_actions/all\n\nbuild(deps): bump the all group')"
webflow_sha="$(commit "GitHub" "noreply@github.com" "build(deps): bump the all group")"
prose_sha="$(commit "Ada" "ada@example.com" "chore: explain the Dependabot schedule")"

expect() { # want-skip, label
  local want="$1" label="$2" got out
  : > "$work/out"
  if out="$(
    cd "$repo"
    PATH="$work/bin:$PATH" \
      GH_TOKEN=dummy GH_REPO=nyuchi/example SHA="$SHA" MANUAL="$MANUAL" \
      FAKE_PULLS="${FAKE_PULLS:-[]}" FAKE_PULLS_STATUS="${FAKE_PULLS_STATUS:-0}" \
      FAKE_COMMIT="${FAKE_COMMIT:-{}}" \
      GITHUB_OUTPUT="$work/out" bash "$work/trunk.sh" 2>&1
  )"; then
    got="$(sed -n 's/^skip=//p' "$work/out" | tail -n 1)"
  else
    got="error"
    echo "$out"
  fi
  if [ "$got" = "$want" ]; then
    ok "$label ($got)"
  else
    bad "$label: wanted skip=$want, got $got"
    echo "$out"
    cat "$work/out"
  fi
  if [ "$want" = true ]; then
    grep -qx 'created=false' "$work/out" || bad "$label: created=false was not emitted"
  fi
}

SHA="$dependabot_sha" MANUAL=true FAKE_PULLS='[{"user":{"login":"dependabot[bot]"}}]' \
  expect false "manual workflow_dispatch still releases a Dependabot merge"

SHA="$dependabot_sha" MANUAL=false FAKE_PULLS='[{"user":{"login":"dependabot[bot]"}}]' \
  expect true "every associated PR from dependabot[bot] is skipped"

SHA="$dependabot_sha" MANUAL=false \
  FAKE_PULLS='[{"user":{"login":"dependabot[bot]"}},{"user":{"login":"dependabot[bot]"}}]' \
  expect true "two Dependabot PRs on one commit are skipped"

SHA="$human_sha" MANUAL=false FAKE_PULLS='[{"user":{"login":"ada"}}]' \
  expect false "a human pull request still releases"

SHA="$human_sha" MANUAL=false \
  FAKE_PULLS='[{"user":{"login":"dependabot[bot]"}},{"user":{"login":"ada"}}]' \
  expect false "a mixed Dependabot and human merge still releases"

SHA="$webflow_sha" MANUAL=false FAKE_PULLS='[{"user":{"login":"dependabot[bot]"}}]' \
  expect true "merge-queue commit authored by GitHub still skips when the PR is Dependabot"

SHA="$dependabot_sha" MANUAL=false FAKE_PULLS='[]' FAKE_PULLS_STATUS=1 \
  FAKE_COMMIT='{"author":{"login":"dependabot[bot]"},"committer":{"login":"dependabot[bot]"},"commit":{"author":{"name":"dependabot[bot]","email":"49699333+dependabot[bot]@users.noreply.github.com"},"committer":{"name":"GitHub","email":"noreply@github.com"},"message":"build(deps): bump foo"}}' \
  expect true "failed PR lookup falls back to the Dependabot commit author"

SHA="$dependabot_sha" MANUAL=false FAKE_PULLS='[]' \
  FAKE_COMMIT='{"author":null,"committer":null,"commit":{"author":{"name":"dependabot[bot]","email":"49699333+dependabot[bot]@users.noreply.github.com"},"committer":{"name":"dependabot[bot]","email":"49699333+dependabot[bot]@users.noreply.github.com"},"message":"build(deps): bump foo"}}' \
  expect true "empty PR lookup falls back to the Dependabot noreply email"

SHA="$merge_sha" MANUAL=false FAKE_PULLS_STATUS=1 FAKE_PULLS='[]' \
  FAKE_COMMIT='{"author":{"login":"cursor[bot]"},"committer":{"login":"web-flow"},"commit":{"author":{"name":"GitHub","email":"noreply@github.com"},"committer":{"name":"GitHub","email":"noreply@github.com"},"message":"Merge pull request #12 from nyuchi/dependabot/github_actions/all\n\nbuild(deps): bump the all group"}}' \
  expect true "failed PR lookup falls back to a merge commit from a dependabot/ branch"

SHA="$dependabot_sha" MANUAL=false FAKE_PULLS_STATUS=1 FAKE_PULLS='[]' \
  FAKE_COMMIT='{"author":{"login":"web-flow"},"committer":{"login":"web-flow"},"commit":{"author":{"name":"GitHub","email":"noreply@github.com"},"committer":{"name":"GitHub","email":"noreply@github.com"},"message":"build(deps): bump foo\n\nSigned-off-by: dependabot[bot] <support@github.com>"}}' \
  expect true "failed PR lookup falls back to a Dependabot trailer"

SHA="$prose_sha" MANUAL=false FAKE_PULLS_STATUS=1 FAKE_PULLS='[]' \
  FAKE_COMMIT='{"author":{"login":"ada"},"committer":{"login":"ada"},"commit":{"author":{"name":"Ada","email":"ada@example.com"},"committer":{"name":"Ada","email":"ada@example.com"},"message":"chore: explain the Dependabot schedule"}}' \
  expect false "a human commit that only mentions Dependabot still releases"

SHA="$human_sha" MANUAL=false FAKE_PULLS='[]' \
  FAKE_COMMIT='{"author":{"login":"ada"},"committer":{"login":"web-flow"},"commit":{"author":{"name":"Ada","email":"ada@example.com"},"committer":{"name":"GitHub","email":"noreply@github.com"},"message":"fix: handle empty input"}}' \
  expect false "empty PR lookup of a human commit still releases"

# auto-release-prs.sh: extract the detection helpers and exercise the same cases.
python3 - << PY
from pathlib import Path
text = Path("$root/scripts/auto-release-prs.sh").read_text()
start = text.index("is_dependabot_login()")
end = text.index("# Trunk release:")
Path("$work/auto.sh").write_text(text[start:end])
PY
test -s "$work/auto.sh"

auto_expect() { # want-skip (0 skip / 1 release), label
  local want="$1" label="$2" got=0
  (
    PATH="$work/bin:$PATH"
    # The extracted helpers do not read ORG; keep the name for the real script.
    # shellcheck disable=SC2034
    ORG=nyuchi
    # shellcheck disable=SC1091
    source "$work/auto.sh"
    dependabot_merge example "$SHA"
  ) || got=$?
  if [ "$got" -eq "$want" ]; then
    ok "auto-release $label"
  else
    bad "auto-release $label: wanted exit $want, got $got"
  fi
}

SHA="$dependabot_sha" FAKE_PULLS='[{"user":{"login":"dependabot[bot]"}}]' FAKE_PULLS_STATUS=0 \
  auto_expect 0 "skips when every associated PR is Dependabot"
SHA="$human_sha" FAKE_PULLS='[{"user":{"login":"ada"}}]' FAKE_PULLS_STATUS=0 \
  auto_expect 1 "releases a human pull request"
SHA="$webflow_sha" FAKE_PULLS='[{"user":{"login":"dependabot[bot]"}}]' FAKE_PULLS_STATUS=0 \
  auto_expect 0 "skips a merge-queue Dependabot PR"
SHA="$merge_sha" FAKE_PULLS='[]' FAKE_PULLS_STATUS=1 \
  FAKE_COMMIT='{"author":{"login":"cursor[bot]"},"committer":{"login":"web-flow"},"commit":{"author":{"name":"GitHub","email":"noreply@github.com"},"committer":{"name":"GitHub","email":"noreply@github.com"},"message":"Merge pull request #12 from nyuchi/dependabot/github_actions/all"}}' \
  auto_expect 0 "falls back to a dependabot/ merge commit"
SHA="$prose_sha" FAKE_PULLS='[]' FAKE_PULLS_STATUS=1 \
  FAKE_COMMIT='{"author":{"login":"ada"},"committer":{"login":"ada"},"commit":{"author":{"name":"Ada","email":"ada@example.com"},"committer":{"name":"Ada","email":"ada@example.com"},"message":"chore: explain the Dependabot schedule"}}' \
  auto_expect 1 "releases a human commit that only mentions Dependabot"

if [ "$fails" -ne 0 ]; then
  echo "$fails Dependabot skip case(s) failed."
  exit 1
fi
echo "All Dependabot skip cases passed."
