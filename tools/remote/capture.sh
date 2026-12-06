#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=tools/remote/lib.sh
source "$HERE/lib.sh"

STACK="$HERE/stack.sh"
RENDERER='(() => { const gl = document.createElement("canvas").getContext("webgl2"); const info = gl.getExtension("WEBGL_debug_renderer_info"); return gl.getParameter(info.UNMASKED_RENDERER_WEBGL); })()'

ref=HEAD
if [ $# -gt 0 ] && [ "$1" != -- ]; then
  ref=$1
  shift
fi
if [ $# -gt 0 ]; then
  [ "$1" = -- ] || {
    log "usage: capture.sh [ref] [-- <art:capture options>]"
    exit 2
  }
  shift
fi

for option in "$@"; do
  case "$option" in
    --out | --out=*)
      log "capture.sh sets --out itself: the files land in tools/art/captures/"
      exit 2
      ;;
  esac
done

sha=$(resolve_ref "$ref") || exit 2
stamp="$(date -u +%Y-%m-%dT%H-%M-%S)-$(git -C "$REPO" rev-parse --short "$sha")"
captures="$REPO/tools/art/captures"
id=""

finish() {
  local status=$1
  [ -z "$id" ] || "$STACK" down "$id" >/dev/null || log "left stack $id on the box"
  [ "$status" -eq 0 ] || [ "$status" -eq 75 ] || exit 1
}
trap 'finish $?' EXIT
trap 'exit 130' INT TERM

up_status=0
id=$("$STACK" up "$sha" | tail -1) || up_status=$?
[ "$up_status" -eq 0 ] || exit "$up_status"

"$STACK" exec "$id" node tools/art/capture.ts "$@" --out "tools/art/captures/$stamp" </dev/null >&2
"$STACK" fetch "$id" "tools/art/captures/$stamp" "$captures" </dev/null
"$STACK" exec "$id" agent-browser --session tw-renderer open about:blank </dev/null >/dev/null
renderer=$("$STACK" exec "$id" agent-browser --session tw-renderer eval "$RENDERER" </dev/null)
"$STACK" exec "$id" agent-browser --session tw-renderer close </dev/null >/dev/null
printf '%s\n' "$renderer" | sed 's/^"//; s/"$//' >"$captures/$stamp/renderer.txt"
printf '%s\n' "$captures/$stamp"
