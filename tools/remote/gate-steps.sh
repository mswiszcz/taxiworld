#!/usr/bin/env bash
set -uo pipefail

summary=()
failed=0

step() {
  local name="$1" start=$SECONDS result=PASS
  shift
  echo "::: $name"
  "$@" </dev/null || {
    result=FAIL
    failed=1
  }
  summary+=("$result $name $((SECONDS - start))s")
}

finish() {
  echo ":::"
  printf '%s\n' "${summary[@]}"
  exit "$failed"
}

step install npm ci --no-audit --no-fund
[ "$failed" -eq 0 ] || finish
step test npm test
step typecheck npm run typecheck
step lint npm run lint
finish
