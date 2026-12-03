#!/usr/bin/env bash
# Usage: tools/art/sky/generate.sh OUT_DIR [N]
# Draws N independent stylised sky panoramas (default 3) with Codex image generation, at most 3 at a time.
# Runs outside the Claude Code sandbox (Codex needs the network).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd)
count=${2:-3}
refs="$root/docs/gdd/reference"

sky() {
  local name=sky-$1
  [ -f "$out/$name-raw.png" ] && { echo "skip $name"; return; }
  local work; work=$(mktemp -d "${TMPDIR:-/tmp}/$name.XXXX")
  cat > "$work/prompt.txt" <<'EOF'
Use your image generation tool to create exactly ONE image. Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

A wide 360-degree panoramic sky for a video game skybox, landscape, as wide as possible (prefer 1536x1024 or wider).

Only sky: no ground, no buildings, no horizon line objects, no sun disc, no birds, no text.

The bottom edge of the image is the horizon: pale light blue haze (#9fd3f7 area) there. The colour deepens upward to a rich saturated blue (#1f6fe0 area) at the top edge.

Big soft puffy stylised cumulus clouds, white with soft lavender-blue shading, sit in the lower half, standing on the horizon band. A few smaller, thinner clouds sit higher. The top quarter of the image is clear gradient blue with no clouds.

Style: the attached game art, a bright stylised arcade look, painterly but clean, crisp cloud shapes, no noise, no photographic detail. The left and right edges must continue into each other seamlessly (a 360° wrap). No cloud may be cut by the left or right edge.
EOF
  echo "start $name"
  local session image=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      -i "$refs/london-pickup.png" -i "$refs/sf-big-air.png" -i "$refs/sf-dropoff.png" \
      - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
    session=$(awk '/^session id:/ {print $3; exit}' "$work/codex.log")
    image=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session" -name '*.png' -print -quit 2>/dev/null)
  fi
  if [ -n "$image" ]; then
    cp "$image" "$out/$name-raw.png"
    echo "done $name"
  else
    echo "FAIL $name (log: $work/codex.log)"
  fi
}

export -f sky
export out refs

seq 1 "$count" | xargs -P 3 -n 1 bash -c 'sky "$1"' _
