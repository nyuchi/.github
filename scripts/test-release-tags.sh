#!/usr/bin/env bash
# Tests for which commits get a version tag. Extracts the "Push the tag and
# release" step from reusable-trunk-release.yml, reusable-auto-tag.yml and
# main-release.yml and runs each against a scratch remote and a fake gh:
#
#   - a merge gets its patch once, and a re-run tags nothing;
#   - a person's minor or major goes on top of that patch, once.
#
# Then runs scripts/auto-release-prs.sh on one repo: every merge is a patch,
# whatever its title, and a breaking title is left for a person.
#
#   bash scripts/test-release-tags.sh
#
# Needs bash, git, and yq or PyYAML.

set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd -P)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

extract() { # workflow, job
  local file="$root/.github/workflows/$1"
  if python3 -c "import yaml" >/dev/null 2>&1; then
    python3 -c 'import sys, yaml
steps = yaml.safe_load(open(sys.argv[1]))["jobs"][sys.argv[2]]["steps"]
print(next(s["run"] for s in steps if s.get("name") == "Push the tag and release"))' "$file" "$2"
  else
    yq -r ".jobs[\"$2\"].steps[] | select(.name == \"Push the tag and release\") | .run" "$file"
  fi
}
extract reusable-trunk-release.yml release > "$work/trunk.sh"
extract reusable-auto-tag.yml tag > "$work/autotag.sh"
extract main-release.yml release > "$work/main.sh"
test -s "$work/trunk.sh" && test -s "$work/autotag.sh" && test -s "$work/main.sh"

mkdir "$work/bin"
printf '#!/usr/bin/env bash\nexit 0\n' > "$work/bin/gh"
chmod +x "$work/bin/gh"

export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$work/gitconfig"
git config --global user.name t
git config --global user.email t@example.com
git config --global init.defaultBranch main
git config --global "url.file://$work/remote.git.insteadOf" "https://x-access-token:tok@github.com/o/r.git"

fails=0
# case_ <label> <script> <tag at the tip, or -> <annotated|light> <bump> <manual> <new tag> <wanted: tagged|kept>
case_() {
  local label="$2: $1" out rc=0 got=kept
  rm -rf "$work/remote.git" "$work/repo"
  git init -q --bare "$work/remote.git"
  git init -q "$work/repo"
  (
    cd "$work/repo"
    git commit -q --allow-empty -m "one"
    git tag -a v0.4.0 -m v0.4.0
    git commit -q --allow-empty -m "two"
    case "$3:$4" in
      -:*) ;;
      *:light) git tag "$3" ;;
      *) git tag -a "$3" -m "$3" ;;
    esac
    git push -q "$work/remote.git" main --tags
  )
  out="$(cd "$work/repo" && PATH="$work/bin:$PATH" GH_TOKEN=tok GH_REPO=o/r PREFIX=v \
    TAG="$7" VERSION="${7#v}" BUMP="$5" MANUAL="$6" COMPUTED=true CREATE_RELEASE=true \
    GITHUB_OUTPUT="$work/out" GITHUB_STEP_SUMMARY=/dev/null bash -e "$work/$2.sh" 2>&1)" || rc=$?
  if git -C "$work/remote.git" rev-parse -q --verify "refs/tags/$7" > /dev/null; then got=tagged; fi
  if [ "$rc" = 0 ] && [ "$got" = "$8" ]; then
    echo "ok   $label"
  else
    echo "FAIL $label: wanted $8, got $got (exit $rc)"
    sed 's/^/     | /' <<<"$out"
    fails=$((fails + 1))
  fi
}

for s in trunk autotag main; do
  case_ "a merge is tagged" "$s" - - patch false v0.4.1 tagged
  case_ "a re-run of a merge tags nothing" "$s" v0.4.1 annotated patch false v0.4.2 kept
  case_ "a release made on GitHub counts too" "$s" v0.5.0 light patch false v0.5.1 kept
  case_ "a minor goes on top of the merge's patch" "$s" v0.4.1 annotated minor true v0.5.0 tagged
  case_ "a major goes on top of the merge's patch" "$s" v0.4.1 light major true v1.0.0 tagged
  case_ "patch 10 is no minor" "$s" v0.4.10 annotated minor true v0.5.0 tagged
  case_ "a second minor on the same commit tags nothing" "$s" v0.5.0 annotated minor true v0.6.0 kept
done

# auto-release-prs.sh, with the remote above and a gh that knows one repo.
cat > "$work/bin/gh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
[ "$1" = release ] && { echo "$5" >> "$CREATED"; exit 0; }
path="$2" expr=.
while [ $# -gt 0 ]; do
  [ "$1" = --jq ] && expr="$2"
  shift
done
case "$path" in
  /repos/o/r) echo '{"default_branch":"main"}' ;;
  /repos/o/r/branches/main) echo '{}' ;;
  /repos/o/r/commits/*/pulls) jq -n --arg t "$TITLE" '[{title: $t, user: {login: "ada"}}]' ;;
  /repos/o/r/commits/*) jq -n --arg s "$TIP" '{sha: $s}' ;;
  /repos/o/r/compare/*) jq -n --arg s "$TIP" '{commits: [{sha: $s}]}' ;;
  *) exit 1 ;;
esac | jq -r "$expr"
EOF
auto_ () { # label, highest tag or -, title, wanted tag or -
  local out rc=0 got
  rm -rf "$work/remote.git" "$work/repo" "$work/created"
  : > "$work/created"
  git init -q --bare "$work/remote.git"
  git init -q "$work/repo"
  git -C "$work/repo" commit -q --allow-empty -m one
  [ "$2" = - ] || git -C "$work/repo" tag "$2"
  git -C "$work/repo" commit -q --allow-empty -m two
  git -C "$work/repo" push -q "$work/remote.git" main --tags
  out="$(PATH="$work/bin:$PATH" GH_TOKEN=tok ORG=o TITLE="$3" CREATED="$work/created" \
    TIP="$(git -C "$work/repo" rev-parse HEAD)" bash "$root/scripts/auto-release-prs.sh" --repo r 2>&1)" || rc=$?
  got="$(cat "$work/created")"
  if [ "${got:--}" = "$4" ]; then
    echo "ok   auto-release: $1"
  else
    echo "FAIL auto-release: $1: wanted $4, got ${got:--} (exit $rc)"
    sed 's/^/     | /' <<<"$out"
    fails=$((fails + 1))
  fi
}
auto_ "a fix is a patch" v0.4.1 "fix: handle empty input" v0.4.2
auto_ "a feature is a patch too" v0.4.1 "feat: add the export button" v0.4.2
auto_ "a merge after a minor is its first patch" v0.5.0 "feat: add the export button" v0.5.1
auto_ "a first release is v0.0.1" - "feat: start" v0.0.1
auto_ "a breaking title is left for a person" v0.4.1 "feat!: drop the old API" -

if [ "$fails" -ne 0 ]; then
  echo "$fails case(s) failed."
  exit 1
fi
echo "All release tag cases passed."
