# T1 — remote gate script

Read `docs/superpowers/ledger/briefs/ro-common.md` first. Its rules apply.

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ro-gate`, branch `ro-gate`, base SHA given in your prompt.

## What to build

Two new files. Create them with exactly this content, then make `gate.sh` executable (`chmod +x`).

### `tools/remote/gate.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail

REMOTE="${TAXIWORLD_REMOTE:-homelab}"
IMAGE="node:24.22.2-bookworm"
ROOT="taxiworld-remote"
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
git -C "$repo" archive "$sha" |
  "$REMOTE" "mkdir -p $dir $ROOT/npm-cache && tar -x -C $dir" || status=$?
[ "$status" -eq 255 ] && unreachable
trap cleanup EXIT
[ "$status" -eq 0 ] || exit 1

echo "gate: $sha on $REMOTE ($run)"
"$REMOTE" "docker run --rm -i --name tw-$run -u \$(id -u):\$(id -g) \
  -e HOME=/tmp -e CI=1 -e npm_config_cache=/npm-cache \
  -v \$HOME/$dir:/app -v \$HOME/$ROOT/npm-cache:/npm-cache -w /app \
  $IMAGE bash -s" <"$here/gate-steps.sh" || status=$?
[ "$status" -eq 255 ] && unreachable
[ "$status" -eq 0 ] || exit 1
```

### `tools/remote/gate-steps.sh`

This file is not run on the Mac. `gate.sh` feeds it to `bash -s` inside the container, so the Mac's copy is always the one that runs, whatever commit is being gated.

```bash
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
```

## Rules these scripts must keep (do not "simplify" them away)

1. `</dev/null` on every step: the script itself arrives on stdin, and a step that reads stdin would eat the rest of it.
2. Only the resolved 40-hex SHA and the run id reach a remote command string. Never the raw ref.
3. `trap cleanup EXIT` is set only after the first remote call returned something other than 255, so an unreachable box is not contacted a second time.
4. A failed install skips the other steps. A failed test, typecheck or lint does not skip the steps after it.
5. Status 255 from `$REMOTE` at either call means unreachable: exit 75. Any other non-zero status: exit 1.
6. Each run has its own directory and container name, so several gates can run at once. The run directory and the container are removed on every exit path, Ctrl-C included.

If `shellcheck` or a live run shows a real defect in the given code, fix it with the smallest change that keeps rules 1–6, and say what you changed and why in the report. Do not restructure.

## Fence

- `tools/remote/gate.sh`, `tools/remote/gate-steps.sh`. Nothing else. Not `package.json`, not docs.
- No automated tests for these scripts (they are glue over ssh and Docker). The live runs below are the check.

## Done check

Run each in the foreground, sandbox off for anything that calls `homelab`. Paste the last lines of each into the report.

1. `shellcheck tools/remote/gate.sh tools/remote/gate-steps.sh` → no output. (`REMOTE` holds a single command name; if shellcheck asks you to quote something, quote it.)
2. `/Users/mswiszcz/Labs/Taxiworld/node_modules/.bin/prettier --check tools/remote` from the worktree root → passes or reports "No files matching" (prettier has no shell parser; either is fine).
3. Green run: `timeout 900 tools/remote/gate.sh` → ends with four `PASS` lines (`install`, `test`, `typecheck`, `lint`) and exit status 0. Expect about 2 minutes.
4. Unknown ref: `tools/remote/gate.sh no-such-ref; echo $?` → `gate: unknown ref: no-such-ref` and `2`.
5. Unreachable: write a two-line script `$TMPDIR/fake-remote` (`#!/bin/sh` / `exit 255`), `chmod +x` it, then `TAXIWORLD_REMOTE="$TMPDIR/fake-remote" tools/remote/gate.sh; echo $?` → the "unreachable" message and `75`.
6. Red run: append the line `const gateProbe: number = "x";` to `shared/src/index.ts`, run `sha=$(git stash create)`, then `git checkout -- shared/src/index.ts`, then `timeout 900 tools/remote/gate.sh "$sha"; echo $?` → `PASS install`, `FAIL typecheck`, a `test` and a `lint` line also present (either result), and exit status `1`. Confirm `git status --short` shows only your two new files afterwards.
7. Nothing left behind: `homelab 'ls taxiworld-remote/runs; docker ps -a --filter name=tw-gate --format "{{.Names}}"'` → no `gate-*` entry of yours. Another worker (T2) uses the same box: leave anything not named `gate-*` / `tw-gate-*` alone.

At most 3 attempts per failing check, then report what is failing with its output.

## Report

Use the template in `ro-common.md`. Add the wall time of the green run and the summary lines of the red run.
