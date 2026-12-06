#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=tools/remote/lib.sh
source "$HERE/lib.sh"

REMOTE="${TAXIWORLD_REMOTE:-homelab}"
RUNS=taxiworld-remote/runs
ID_PATTERN='^stack-[0-9a-f]{12}-[0-9]+-[0-9]+$'
READY_TRIES=120
READY_PAUSE=5

usage() {
  log "usage: stack.sh up [ref]"
  log "       stack.sh exec <id> <cmd...>"
  log "       stack.sh fetch <id> <path> <local dir>"
  log "       stack.sh down <id>"
  log "       stack.sh list"
  exit 2
}

remote() {
  local status=0
  "$REMOTE" "$@" || status=$?
  if [ "$status" -eq 255 ]; then
    log "the box is unreachable through '$REMOTE'"
    return 75
  fi
  return "$status"
}

check_id() {
  [[ $1 =~ $ID_PATTERN ]] || {
    log "not a stack id: $1"
    exit 2
  }
}

ship() {
  local sha=$1 dir=$2 statuses
  set +e
  git -C "$REPO" archive "$sha" | remote "mkdir -p $dir && tar -x -C $dir && git init -q $dir && echo $sha > $dir/.git/HEAD"
  statuses=("${PIPESTATUS[@]}")
  set -e
  [ "${statuses[1]}" -eq 0 ] || return "${statuses[1]}"
  [ "${statuses[0]}" -eq 0 ] || return 1
}

build_image() {
  log "browser image $1"
  remote "docker image inspect $1 >/dev/null 2>&1 || docker build -q -t $1 - >&2" <"$HERE/Dockerfile"
}

start_services() {
  remote "bash -s -- $1 $2 $READY_TRIES $READY_PAUSE" <<'REMOTE_SCRIPT'
set -euo pipefail
stack=$1 tag=$2 tries=$3 pause=$4
run=$HOME/taxiworld-remote/runs/$stack
cache=$HOME/taxiworld-remote/npm-cache
mkdir -p "$cache"

docker network create "tw-$stack" >/dev/null
docker run -d -q --name "tw-$stack-pg" --network "tw-$stack" --network-alias postgres \
  --tmpfs /var/lib/postgresql \
  -e POSTGRES_USER=taxiworld -e POSTGRES_PASSWORD=taxiworld -e POSTGRES_DB=taxiworld \
  postgres:18 >/dev/null
docker run -d -q --name "tw-$stack-redis" --network "tw-$stack" --network-alias redis \
  --tmpfs /data redis:8 >/dev/null

echo "waiting for postgres" >&2
for _ in $(seq 1 60); do
  docker exec "tw-$stack-pg" pg_isready -q -h 127.0.0.1 -U taxiworld && break
  sleep 1
done
docker exec "tw-$stack-pg" pg_isready -q -h 127.0.0.1 -U taxiworld

docker run -d --name "tw-$stack-app" --network "tw-$stack" --init \
  -u "$(id -u):$(id -g)" \
  --device /dev/dri \
  --group-add "$(stat -c %g /dev/dri/card0)" --group-add "$(stat -c %g /dev/dri/renderD128)" \
  -e HOME=/tmp -e npm_config_cache=/npm-cache \
  -e AGENT_BROWSER_ARGS=--use-angle=vulkan \
  -e DATABASE_URL=postgres://taxiworld:taxiworld@postgres:5432/taxiworld \
  -e REDIS_URL=redis://redis:6379 \
  -v "$run:/repo" -v "$cache:/npm-cache" -w /repo \
  "$tag" \
  bash -c 'npm ci --no-audit --no-fund && { npm run start -w server & npm run dev -w client -- --host :: & wait -n; }' >/dev/null

echo "waiting for npm ci, the server and the client" >&2
probe='Promise.all(["http://localhost:5173", "http://localhost:3000/health"].map((u) => fetch(u))).then((r) => process.exit(r.every((x) => x.ok) ? 0 : 1), () => process.exit(1))'
for _ in $(seq 1 "$tries"); do
  if [ "$(docker inspect -f '{{.State.Running}}' "tw-$stack-app")" != true ]; then
    echo "the app container stopped" >&2
    docker logs --tail 40 "tw-$stack-app" >&2
    exit 1
  fi
  docker exec "tw-$stack-app" node -e "$probe" 2>/dev/null && exit 0
  sleep "$pause"
done
echo "the stack was not ready in time" >&2
docker logs --tail 40 "tw-$stack-app" >&2
exit 1
REMOTE_SCRIPT
}

up() {
  [ $# -le 1 ] || usage
  local sha id tag
  sha=$(resolve_ref "${1:-HEAD}") || exit 2
  id="stack-${sha:0:12}-$(date +%s)-$$"
  trap 'up_failed $? '"$id" EXIT
  trap 'exit 130' INT TERM
  log "stack $id for $sha"
  tag="tw-browser:$(shasum -a 256 "$HERE/Dockerfile" | cut -c1-12)"
  ship "$sha" "$RUNS/$id"
  build_image "$tag"
  start_services "$id" "$tag"
  trap - EXIT INT TERM
  log "stack $id is up"
  printf '%s\n' "$id"
}

up_failed() {
  local status=$1 id=$2
  log "up failed, tearing down $id"
  down "$id" || true
  [ "$status" -eq 75 ] && exit 75
  exit 1
}

exec_in() {
  [ $# -ge 2 ] || usage
  local id=$1
  shift
  check_id "$id"
  remote "docker exec -i -w /repo tw-$id-app $(printf '%q ' "$@")"
}

fetch() {
  [ $# -eq 3 ] || usage
  local id=$1 path=$2 dir=$3 statuses
  check_id "$id"
  mkdir -p "$dir"
  set +e
  remote "docker cp $(printf '%q' "tw-$id-app:/repo/$path") -" | tar -x -C "$dir"
  statuses=("${PIPESTATUS[@]}")
  set -e
  [ "${statuses[0]}" -eq 0 ] || return "${statuses[0]}"
  [ "${statuses[1]}" -eq 0 ] || return 1
}

down() {
  [ $# -eq 1 ] || usage
  check_id "$1"
  remote "bash -s -- $1" <<'REMOTE_SCRIPT'
set -euo pipefail
stack=$1
docker ps -aq --filter "name=^tw-$stack-" | xargs -r docker rm -fv >/dev/null
docker network ls -q --filter "name=^tw-$stack\$" | xargs -r docker network rm >/dev/null
rm -rf "$HOME/taxiworld-remote/runs/$stack"
REMOTE_SCRIPT
}

list() {
  [ $# -eq 0 ] || usage
  remote "docker ps -a --filter name=^tw-stack- --format '{{.Names}}'" | sed -n 's/^tw-\(stack-.*\)-app$/\1/p'
}

command=${1:-}
[ $# -gt 0 ] && shift
case "$command" in
  up) up "$@" ;;
  exec) exec_in "$@" ;;
  fetch) fetch "$@" ;;
  down) down "$@" ;;
  list) list "$@" ;;
  *) usage ;;
esac
