#!/usr/bin/env bash
set -euo pipefail

REMOTE="${TAXIWORLD_REMOTE:-homelab}"
IMAGE="node:24.22.2-bookworm"
ROOT="taxiworld-remote"
LOCK="$ROOT/gate.lock"
UNREACHABLE=75

ref="${1:-HEAD}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(git -C "$here" rev-parse --show-toplevel)"
sha="$(git -C "$repo" rev-parse --verify --quiet "${ref}^{commit}")" || {
  echo "gate: unknown ref: $ref" >&2
  exit 2
}
run="gate-${sha:0:12}-$(date +%s)-$$"
dir="$ROOT/runs/$run"

unreachable() {
  echo "gate: $REMOTE is unreachable; run the gate locally (npm test, npm run typecheck, npm run lint)" >&2
  exit "$UNREACHABLE"
}

cleanup() {
  "$REMOTE" "docker rm -f tw-$run >/dev/null 2>&1; rm -rf $dir" || true
}

status=0
trap cleanup EXIT
git -C "$repo" archive "$sha" |
  "$REMOTE" "mkdir -p $dir $ROOT/npm-cache && tar -x -C $dir" || status=$?
if [ "$status" -eq 255 ]; then
  trap - EXIT
  unreachable
fi
[ "$status" -eq 0 ] || exit 1

echo "gate: $sha on $REMOTE ($run)"
"$REMOTE" "flock -n $LOCK true || echo 'gate: waiting for another gate on the box' >&2
  flock $LOCK sh -c '[ -d $dir ] && docker run --rm -i --name tw-$run -u \$(id -u):\$(id -g) \
  -e HOME=/tmp -e CI=1 -e npm_config_cache=/npm-cache \
  -v \$HOME/$dir:/app -v \$HOME/$ROOT/npm-cache:/npm-cache -w /app \
  $IMAGE bash -s'" <"$here/gate-steps.sh" || status=$?
[ "$status" -eq 255 ] && unreachable
[ "$status" -eq 0 ] || exit 1
