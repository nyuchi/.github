#!/usr/bin/env bash
# Bring the repositories of the orgs you name in line with the trunk-based
# settings in this directory: repository merge settings from repository.json,
# and the merge queue on the default branch set to SQUASH.
#
#   settings/apply.sh [--apply] <org> [<org> ...]
#
# Without --apply it only reads and prints what it would change. Needs gh
# (logged in with admin:org and repo scopes) and jq. Rulesets are found by
# their merge_queue rule, not by name. Nothing is deleted; every ruleset it
# changes is saved first to settings-backup-<time>/. A queue ruleset that
# targets only some other branch (for example a leftover `staging` one) is
# reported and left alone.
set -euo pipefail

apply=false
if [ "${1:-}" = "--apply" ]; then apply=true; shift; fi
[ "$#" -ge 1 ] || { echo "usage: $0 [--apply] <org> [<org> ...]" >&2; exit 2; }
here="$(cd "$(dirname "$0")" && pwd -P)"
backup="settings-backup-$(date -u +%Y%m%dT%H%M%SZ)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

say() { printf '%s\n' "$*"; }
# send <method> <path> <json file>: do it, or say what would be done.
send() {
  if $apply; then
    gh api -X "$1" "$2" --input "$3" --silent
    say "  done: $1 $2"
  else
    say "  would: $1 $2"
  fi
}
writable() { jq '{name, target, enforcement, conditions, rules, bypass_actors}'; }

for org in "$@"; do
  say "== $org"
  gh repo list "$org" --no-archived --limit 300 --json name,defaultBranchRef \
    --jq '.[] | "\(.name) \(.defaultBranchRef.name)"' |
    while read -r name default; do
      repo="$org/$name"
      say "$repo (default branch $default)"
      send PATCH "/repos/$repo" "$here/repository.json"

      gh api "/repos/$repo/rulesets" --jq '.[] | select(.source_type == "Repository") | .id' |
        while read -r id; do
          gh api "/repos/$repo/rulesets/$id" > "$work/rs.json"
          jq -e '[.rules[] | select(.type == "merge_queue")] | length > 0' "$work/rs.json" > /dev/null || continue
          rname="$(jq -r .name "$work/rs.json")"
          # Does it cover the default branch?
          if ! jq -e --arg d "refs/heads/$default" \
            '.conditions.ref_name.include | any(. == "~DEFAULT_BRANCH" or . == "~ALL" or . == $d)' \
            "$work/rs.json" > /dev/null; then
            say "  queue ruleset '$rname' does not cover $default: left alone"
            continue
          fi
          method="$(jq -r '[.rules[] | select(.type == "merge_queue") | .parameters.merge_method][0]' "$work/rs.json")"
          if [ "$method" = "SQUASH" ]; then
            say "  queue ruleset '$rname' already SQUASH"
            continue
          fi
          say "  queue ruleset '$rname' is $method -> SQUASH"
          mkdir -p "$backup/$org"
          cp "$work/rs.json" "$backup/$org/$name-$id.json"
          writable < "$work/rs.json" |
            jq '(.rules[] | select(.type == "merge_queue") | .parameters.merge_method) = "SQUASH"' > "$work/new.json"
          send PUT "/repos/$repo/rulesets/$id" "$work/new.json"
        done
    done
done

say ""
say "Org and enterprise rulesets are not touched here: keep them matching"
say "settings/rulesets/org-wide-main-protection.json and enterprise-main-protection.json."
$apply || say "(dry run: nothing was changed; add --apply to make the changes)"
