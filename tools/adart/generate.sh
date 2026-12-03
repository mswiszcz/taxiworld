#!/usr/bin/env bash
# Usage: tools/adart/generate.sh [id ...]   e.g. tools/adart/generate.sh pigeon-post-tall
# Draws one parody illustration per row of parody-art.tsv with Codex image generation into
# art/raw/parody-<id>.png (gitignored), then fits it to the art size of its kind into
# art/parody-<id>.png. An existing raw is only re-fitted: delete it to draw a new one.
# Runs outside the Claude Code sandbox (Codex needs the network).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
main=$(cd "$(git -C "$root" rev-parse --git-common-dir)/.." && pwd)
export ADART_REFERENCE="${ADART_REFERENCE:-$root/docs/gdd/reference}"
export ADART_BOARDS="${ADART_BOARDS:-$main/.claude/worktrees/tripo-boards/docs/gdd/reference/boards}"
export ADART_TRIPO="${ADART_TRIPO:-$main/tools/art/tripo/out}"
export here
jobs=${ADART_JOBS:-3}

draw() {
  local id=$1 refs=$2 brief=$3 raw=$4 shape
  case "$id" in
    *-wide) shape="landscape 3:2 (1536x1024), composed as a wide 4:1 banner: keep the scene inside a horizontal band across the middle of the image and just continue the background above and below it. All positions below are fractions of that band" ;;
    *-tall) shape="portrait 2:3 (1024x1536)" ;;
    *-mural) shape="portrait 2:3 (1024x1536), painted as a mural; keep 5% calm margin top and bottom, it gets trimmed" ;;
  esac
  local work; work=$(mktemp -d "${TMPDIR:-/tmp}/adart-$id.XXXX")
  cat > "$work/prompt.txt" <<EOF
Use your image generation tool to create exactly ONE image. Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

An illustration for a billboard in an arcade driving game. Format: $shape.

Scene: $brief

Style: match the attached reference boards: polished stylised low-poly 3D render, glossy toy-like materials, saturated sunny arcade palette, soft studio light, chunky readable silhouettes, any people as blocky toy figures. Not photographic.

Calm areas: the areas described as calm or empty are flat colour or a soft gradient in the tone given, with no objects, no detail and no busy texture, because large text is printed there later.

Absolutely no text, letters, numbers, logos, brand marks, signage or labels anywhere in the image.
EOF
  local args=() ref
  for ref in $refs; do
    case "$ref" in
      reference/*) args+=(-i "$ADART_REFERENCE/${ref#reference/}") ;;
      boards/*) args+=(-i "$ADART_BOARDS/${ref#boards/}") ;;
      tripo/*) args+=(-i "$ADART_TRIPO/${ref#tripo/}") ;;
    esac
  done
  echo "start $id"
  local session image=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" "${args[@]}" \
      - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
    session=$(awk '/^session id:/ {print $3; exit}' "$work/codex.log")
    image=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session" -name '*.png' -print -quit 2>/dev/null)
  fi
  [ -n "$image" ] || { echo "FAIL $id (log: $work/codex.log)"; return 1; }
  cp "$image" "$raw"
}

# Fit: magick operators that cut the raw to the kind's aspect (tsv column 4). Empty means a
# centred crop. The result is resized to the exact art size and quantised.
fit() {
  local id=$1 fit=$2 raw=$3 size aspect
  case "$id" in
    *-wide) size=2048x512 aspect=4:1 ;;
    *-tall) size=512x768 aspect=2:3 ;;
    *-mural) size=720x976 aspect=720:976 ;;
  esac
  # shellcheck disable=SC2086
  magick "$raw" ${fit:--gravity center -crop $aspect +repage} +repage -resize "$size!" -strip \
    -colors 256 "PNG8:$here/art/parody-$id.png"
  echo "done $id"
}

by_id() {
  local id refs brief fit raw
  IFS=$'\t' read -r id refs brief fit < <(awk -F'\t' -v n="$1" '$1 == n' "$here/parody-art.tsv")
  [ -n "${id:-}" ] || { echo "unknown illustration $1"; return 1; }
  raw="$here/art/raw/parody-$id.png"
  [ -f "$raw" ] || draw "$id" "$refs" "$brief" "$raw" || return 0
  fit "$id" "${fit:-}" "$raw"
}

export -f draw fit by_id
mkdir -p "$here/art/raw"

# shellcheck disable=SC2016
{ if [ $# -gt 0 ]; then printf '%s\n' "$@"; else cut -f1 "$here/parody-art.tsv"; fi; } \
  | xargs -P "$jobs" -n 1 bash -c 'by_id "$1"' _
