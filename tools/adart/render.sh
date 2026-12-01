#!/usr/bin/env bash
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
out="$(cd "$here/../../server/ads" && pwd)"
session="${ADART_SESSION:-taxiworld-adart}"

trap 'agent-browser --session "$session" close' EXIT

size() {
  case "$1" in
    *-wide) echo "2048 512" ;;
    *-tall) echo "512 768" ;;
    *-mural) echo "768 1024" ;;
    *) return 1 ;;
  esac
}

for html in "$here"/*.html; do
  id="$(basename "$html" .html)"
  read -r w h < <(size "$id") || { echo "unknown kind: $id" >&2; exit 1; }
  agent-browser --session "$session" set viewport "$w" "$h" 1
  agent-browser --session "$session" open "file://$html"
  loaded="$(agent-browser --session "$session" eval 'document.fonts.ready.then(() => document.fonts.check("40px \"Lilita One\""))')"
  [[ "$loaded" == *true* ]] || { echo "font not loaded: $id" >&2; exit 1; }
  agent-browser --session "$session" screenshot "$out/$id.png"
  echo "$id ${w}x${h}"
done
