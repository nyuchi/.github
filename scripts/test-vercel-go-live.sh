#!/usr/bin/env bash
# Tests for reusable-vercel-go-live.yml. Extracts its scripts and runs them
# against a fake Vercel: a `curl` that answers from, and changes, a state file.
#
#   bash scripts/test-vercel-go-live.sh
#
# Needs bash, git, jq, and yq or PyYAML.

set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd -P)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
workflow="$root/.github/workflows/reusable-vercel-go-live.yml"

extract() { # job, step index or id
  if python3 -c "import yaml" >/dev/null 2>&1; then
    python3 -c 'import sys, yaml
steps = yaml.safe_load(open(sys.argv[1]))["jobs"][sys.argv[2]]["steps"]
print(next(s["run"] for s in steps if s.get("id") == sys.argv[3] or s.get("name") == sys.argv[3]))' \
      "$workflow" "$1" "$2"
  else
    yq -r ".jobs[\"$1\"].steps[] | select(.id == \"$2\" or .name == \"$2\") | .run" "$workflow"
  fi
}
extract release "A minor or a major, from main" > "$work/guard.sh"
extract go-live check > "$work/check.sh"
extract go-live promote > "$work/promote.sh"
test -s "$work/guard.sh" && test -s "$work/check.sh" && test -s "$work/promote.sh"

fails=0
report() { # label, wanted exit, wanted text, got exit, output
  if [ "$2" = "$4" ] && [[ "$5" == *"$3"* ]]; then
    echo "ok   $1"
  else
    echo "FAIL $1: wanted exit $2 and '$3', got exit $4"
    sed 's/^/     | /' <<<"$5"
    fails=$((fails + 1))
  fi
}

# --- who may release, and from where
guard() { # label, exit, text, bump, ref
  local out rc=0
  out="$(BUMP="$4" REF="$5" MAIN=refs/heads/main bash -e "$work/guard.sh" 2>&1)" || rc=$?
  report "guard: $1" "$2" "$3" "$rc" "$out"
}
guard "a minor from main" 0 "" minor refs/heads/main
guard "a major from main" 0 "" major refs/heads/main
guard "a patch never goes live" 1 "Only a minor or a major" patch refs/heads/main
guard "an empty bump is refused" 1 "Only a minor or a major" "" refs/heads/main
guard "another branch is refused" 1 "Run this from main" minor refs/heads/feature
guard "a tag is refused" 1 "Run this from main" minor refs/tags/v0.5.0

# --- which tags go live
git init -q -b main "$work/repo"
(
  cd "$work/repo"
  git config user.name t && git config user.email t@example.com && git config commit.gpgsign false
  git commit -q --allow-empty -m one
  git update-ref refs/remotes/origin/main HEAD
  git checkout -q -b side
  git commit -q --allow-empty -m two
)
check() { # label, exit, text, tag, branch
  local out rc=0
  git -C "$work/repo" checkout -q "$5"
  out="$(cd "$work/repo" && TAG="$4" MAIN=main GITHUB_OUTPUT=/dev/stdout bash -e "$work/check.sh" 2>&1)" || rc=$?
  report "check: $1" "$2" "$3" "$rc" "$out"
}
check "a minor" 0 "tag=v0.5.0" v0.5.0 main
check "a major" 0 "tag=v1.0.0" v1.0.0 main
check "a patch does not go live" 1 "not a minor or a major" v0.5.1 main
check "patch 10 is not a minor" 1 "not a minor or a major" v0.5.10 main
check "a release candidate does not go live" 1 "not a minor or a major" v1.0.0-rc.0 main
check "a tag off main does not go live" 1 "is not on main" v0.5.0 side

# --- the fake Vercel
mkdir "$work/bin"
cat > "$work/bin/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
method="" body="" url="" auth=""
while [ $# -gt 0 ]; do
  case "$1" in
    -X) method="$2"; shift ;;
    -H) case "$2" in Authorization:*) auth="$2" ;; esac; shift ;;
    --data) body="$2"; shift ;;
    --max-time) shift ;;
    -*) ;;
    *) url="$1" ;;
  esac
  shift
done
say() { jq -c "$@" "$STATE"; }
put() { jq "$@" "$STATE" > "$STATE.new" && mv "$STATE.new" "$STATE"; }
no() { echo "{\"error\":{\"code\":\"$1\"}}"; exit 22; }
[ "$auth" = "Authorization: Bearer tok" ] || no forbidden
[[ "$url" == *slug=nyuchi ]] || no no_team
path="${url#https://api.vercel.com}"
query="${path#*\?}" path="${path%%\?*}"
echo "$method $path" >> "$LOG"
case "$method $path" in
  "GET /v9/projects/prj_"*/domains) say '{domains: [.domains[] | {name, verified}]}' ;;
  "GET /v9/projects/"*)
    [ "${path##*/}" = "$(jq -r .name "$STATE")" ] || no not_found
    say '{id: "prj_1"}' ;;
  "GET /v6/deployments")
    [[ "$query" == *projectId=prj_1* && "$query" == *target=production* && "$query" == *sha=abc* ]] || no bad_query
    say '{deployments: [.deployments[] | select(.sha == "abc") | {uid, readyState: .states[0]}]}' ;;
  "POST /v13/deployments")
    jq -e '.target == "production" and .gitSource.sha == "abc" and .gitSource.org == "o" and .gitSource.repo == "r"' <<<"$body" > /dev/null || no bad_body
    put '.deployments = [{uid: "dpl_new", sha: "abc", states: .new}] + .deployments'
    say '{id: "dpl_new"}' ;;
  "GET /v13/deployments/"*)
    say --arg d "${path##*/}" '.deployments[] | select(.uid == $d) | {readyState: .states[0]}'
    put --arg d "${path##*/}" '.deployments |= map(if .uid == $d and (.states | length) > 1 then .states |= .[1:] else . end)' ;;
  "GET /v4/aliases/"*)
    say -e --arg n "${path##*/}" '.domains[] | select(.name == $n and .on != null) | {deploymentId: .on}' || no not_found ;;
  "POST /v10/projects/prj_1/promote/"*)
    [ "$(jq -r .promote "$STATE")" != refused ] || no forbidden
    put --arg d "${path##*/}" 'if .promote == "stuck" then .domains[0].on = $d else .domains |= map(.on = $d) end' ;;
  *) no "unexpected: $method $path" ;;
esac
EOF
chmod +x "$work/bin/curl"

n=0
# run <label> <exit> <text> <promoted: yes|no> <new builds> <state filter> [projects] [token]
run() {
  local out rc=0 promoted=no builds
  n=$((n + 1))
  jq -n "{name: \"site\", promote: \"ok\", new: [\"QUEUED\", \"BUILDING\", \"READY\"],
    deployments: [
      {uid: \"dpl_main\", sha: \"abc\", states: [\"READY\"]},
      {uid: \"dpl_old\", sha: \"old\", states: [\"READY\"]}],
    domains: [
      {name: \"site.example\", verified: true, on: \"dpl_old\"},
      {name: \"site.vercel.app\", verified: true, on: \"dpl_old\"}]} | $6" > "$work/state$n"
  : > "$work/log$n"
  out="$(PATH="$work/bin:$PATH" STATE="$work/state$n" LOG="$work/log$n" \
    VERCEL_TOKEN="${8-tok}" VERCEL_TEAM=nyuchi VERCEL_PROJECTS="${7:-site}" REPO=o/r BRANCH=main \
    SHA=abc TAG=v0.5.0 POLL_SECONDS=0 BUILD_POLLS=5 DOMAIN_POLLS=3 GITHUB_STEP_SUMMARY=/dev/null \
    bash -e "$work/promote.sh" 2>&1)" || rc=$?
  report "$1" "$2" "$3" "$rc" "$out"
  grep -q '/promote/' "$work/log$n" && promoted=yes
  builds="$(grep -c '^POST /v13/deployments' "$work/log$n" || true)"
  if [ "$promoted $builds" != "$4 $5" ]; then
    echo "FAIL $1: wanted promoted=$4 with $5 new build(s), got promoted=$promoted with $builds"
    fails=$((fails + 1))
  fi
}

run "the build main already made goes live, with no new build" 0 "v0.5.0 is live" yes 0 .
run "a build under way is waited for" 0 "v0.5.0 is live" yes 0 '.deployments[0].states = ["BUILDING", "BUILDING", "READY"]'
run "no build yet: one is started" 0 "v0.5.0 is live" yes 1 'del(.deployments[0])'
run "a skipped (canceled) build: one is started" 0 "v0.5.0 is live" yes 1 '.deployments[0].states = ["CANCELED"]'
run "an earlier failed build is tried once more" 0 "v0.5.0 is live" yes 1 '.deployments[0].states = ["ERROR"]'
run "a finished build wins over a newer failed one" 0 "v0.5.0 is live" yes 0 \
  '.deployments = [{uid: "dpl_bad", sha: "abc", states: ["ERROR"]}] + .deployments'
run "a build that fails leaves the live site alone" 1 "left as it is" no 1 'del(.deployments[0]) | .new = ["BUILDING", "ERROR"]'
run "a build that never finishes leaves the live site alone" 1 "did not finish (BUILDING)" no 0 '.deployments[0].states = ["BUILDING"]'
run "already live: nothing to do" 0 "already live" no 0 '.domains |= map(.on = "dpl_main")'
run "one domain on the old build is not live yet" 0 "v0.5.0 is live" yes 0 '.domains[0].on = "dpl_main"'
run "a new domain with no build behind it" 0 "v0.5.0 is live" yes 0 '.domains[0].on = null'
run "an unverified domain is not waited for" 0 "already live" no 0 '.domains |= map(.on = "dpl_main") | .domains[0] += {verified: false, on: null}'
run "a refused promotion fails" 1 "Vercel refused POST" yes 0 '.promote = "refused"'
run "a domain that stays behind fails the run" 1 "still not serving v0.5.0: site.vercel.app" yes 0 '.promote = "stuck"'
run "an unknown project fails" 1 "Vercel refused GET /v9/projects/typo" no 0 . typo
run "one bad project does not stop the others" 1 "site: v0.5.0 is live" yes 0 . "typo site"
run "no token: a clear error" 1 "VERCEL_TOKEN secret is not set" no 0 . site ""
run "a bad token fails" 1 "Vercel refused GET" no 0 . site wrong

if [ "$fails" -ne 0 ]; then
  echo "$fails case(s) failed."
  exit 1
fi
echo "All go-live cases passed."
