#!/usr/bin/env bash
# Usage: tools/art/textures/generate.sh OUT_DIR [texture ...]
# Draws one seamless tiling texture per row of textures.tsv with Codex image generation,
# in neutral tones the game multiplies by each surface's colour, then makes it tile (tile.py).
# Runs outside the Claude Code sandbox (Codex needs the network).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd); shift
boards="$root/docs/gdd/reference/boards"
jobs=${TEXTURE_JOBS:-3}

texture() {
  local name=$1 desc=$2
  [ -f "$out/$name.png" ] && { echo "skip $name"; return; }
  local work; work=$(mktemp -d "${TMPDIR:-/tmp}/texture-$name.XXXX")
  cat > "$work/prompt.txt" <<EOF
Use your image generation tool to create exactly ONE image. Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

A seamless tiling game texture, square 1024x1024. Surface: $desc.

Style: match the attached environment boards: stylised, clean, slightly painterly arcade look with crisp shapes, not photographic and not noisy. View it flat and face-on (orthographic, no perspective), with flat even lighting: no shadows cast across it, no vignette, no highlights from a light source.

Colour: neutral, almost greyscale, light values (mostly between 60 % and 95 % brightness) with medium contrast: shapes (bricks, joints, slates, seams) must read clearly from a distance, as in a stylised game, because the game multiplies it by the surface's own colour. No strong hue.

Tiling: the pattern must continue across all four edges with no border, frame, seam or object cut by the edge. Fill the whole square edge to edge. No text, no logos, no labels.
EOF
  echo "start $name"
  local session image=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      -i "$boards/env-ny-downtown-kit.png" -i "$boards/env-sf-hill-kit.png" \
      - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
    session=$(awk '/^session id:/ {print $3; exit}' "$work/codex.log")
    image=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session" -name '*.png' -print -quit 2>/dev/null)
  fi
  if [ -n "$image" ]; then
    cp "$image" "$out/$name-raw.png"
    uv run --quiet "$here/tile.py" "$out/$name-raw.png" "$out/$name.png" || echo "TILE FAIL $name"
    echo "done $name"
  else
    echo "FAIL $name (log: $work/codex.log)"
  fi
}

by_name() {
  local name desc
  IFS=$'\t' read -r name desc < <(awk -F'\t' -v n="$1" '$1 == n' "$here/textures.tsv")
  [ -n "${name:-}" ] || { echo "unknown texture $1"; return 1; }
  texture "$name" "$desc"
}

export -f texture by_name
export out here boards

# shellcheck disable=SC2016
{ if [ $# -gt 0 ]; then printf '%s\n' "$@"; else cut -f1 "$here/textures.tsv"; fi; } \
  | xargs -P "$jobs" -n 1 bash -c 'by_name "$1"' _
