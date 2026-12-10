#!/usr/bin/env bash
# Usage: tools/art/tripo/generate.sh OUT_DIR [asset ...]
# Generates a 2x2 orthographic reference board per asset with Codex image generation,
# then crops it into square front/right/back/left views for Tripo multiview (crop.py).
# TRIPO_SHOT=front generates one full-frame front view per asset instead (front.png, no crop).
# TRIPO_SHOT=tpose generates paired Front T-pose + True Top-Down views (front.png + top.png) per Atomic's workflow.
# Runs outside the Claude Code sandbox (Codex needs the network).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd); shift
refs="$root/docs/gdd/reference"
jobs=${TRIPO_JOBS:-4}
shot=${TRIPO_SHOT:-board}

style_refs() {
  local b="$refs/boards"
  case $1 in
    vehicle | part) echo "$b/vehicle-taxi-driver.png $refs/london-pickup.png" ;;
    character | body | outfit | sheet) echo "$b/character-driver.png $b/vehicle-taxi-driver.png" ;;
    animal) echo "$b/character-driver.png $refs/london-pickup.png" ;;
    *) echo "$b/env-ny-downtown-kit.png $b/env-sf-hill-kit.png $refs/london-pickup.png" ;;
  esac
}

board() {
  local name=$1 kind=$2 aspect=$3 desc=$4 dir="$out/$1"
  [ -f "$dir/$shot.png" ] && { echo "skip $name"; return; }
  local layout
  case $aspect in
    L) layout="landscape 3:2 (1536x1024)" ;;
    P) layout="portrait 2:3 (1024x1536)" ;;
    S) layout="square (1024x1024)" ;;
  esac
  local views="Layout: $layout, a 2x2 grid of four orthographic views of the SAME object at the SAME scale, each centred in its cell with generous margin and nothing crossing into another cell: top-left FRONT view (subject faces the viewer), top-right RIGHT side view (the subject's own right side — draw the true right side, never mirror the left side if straps or badges are asymmetric, with the front pointing RIGHT), bottom-left BACK view, bottom-right LEFT side view (front pointing LEFT). Camera at the object's mid-height, true orthographic, no perspective. If the subject is a character, draw empty open hands with no weapon, tool, bag, or prop held (anything worn stays holstered or strapped cleanly so hands do not fuse in 3D reconstruction). Plain flat light-grey (#E6E6E6) background, even neutral studio lighting, no cast shadows, no ground plane, no labels, no grid lines, no borders, no extra text beyond what the subject itself carries. The four views must be perfectly consistent with each other."
  local purpose="a 3D model reference board for Tripo multiview image-to-3D"
  local scale="draw all four views at one shared scale standing on the same ground line"
  if [ "$shot" = front ]; then
    purpose="a single reference image for Tripo image-to-3D"
    scale="show the whole subject, nothing cropped"
    views="Layout: $layout, exactly ONE view: the FRONT view (subject faces the viewer straight on), centred, filling about 80% of the frame with an even margin all round. Ignore any mention of side or back views in the subject description. Camera at the object's mid-height, true orthographic, no perspective. Plain flat light-grey (#E6E6E6) background, even neutral studio lighting, no cast shadows, no ground plane, no labels, no grid lines, no borders, no extra text beyond what the subject itself carries."
  elif [ "$shot" = tpose ]; then
    local dir_tpose="$out/$name"
    [ -f "$dir_tpose/front.png" ] && [ -f "$dir_tpose/top.png" ] && { echo "skip $name (tpose)"; return; }
    tpose_pair "$name" "$kind" "$desc" "$dir_tpose"
    return
  fi
  [ "$kind" = sheet ] && views="Layout: $layout, a neat sticker sheet of flat front-facing decal elements in evenly spaced rows, each element separate with clear space around it, drawn in the same rendering style. Plain flat light-grey (#E6E6E6) background, no labels, no grid lines, no borders."
  local work; work=$(mktemp -d "${TMPDIR:-/tmp}/tripo-$name.XXXX")
  cat > "$work/prompt.txt" <<EOF
Use your image generation tool to create exactly ONE image. Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

It is $purpose. Subject: $desc.

Match the fidelity and rendering of the attached model boards exactly: a polished, high-quality stylised low-poly game asset. Faceted geometry with crisp bevelled edges and plenty of secondary detail, rendered like a professional 3D model sheet: soft studio key light, gentle gradients and ambient occlusion across faces, slight gloss on paint, plastic and glass, emissive parts glowing. Saturated, vibrant arcade palette, toy-like styling. Not flat vector art, not blocky voxel or Minecraft style. Original design only: no logos, brand names, game titles or real-product markings, and no readable text unless the subject description asks for it.

Proportions: keep true real-world proportions. Where the subject states dimensions, match them exactly (length, width and height in the stated ratio, e.g. a 4.5 m long, 1.8 m wide car is 2.5 times longer in the side views than it is wide in the front view). Never squash or stretch a view, and $scale.

$views
EOF
  echo "start $name"
  local images=() ref
  for ref in $(style_refs "$kind"); do images+=(-i "$ref"); done
  local session image=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      "${images[@]}" - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
    session=$(awk '/^session id:/ {print $3; exit}' "$work/codex.log")
    image=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session" -name '*.png' -print -quit 2>/dev/null)
  fi
  if [ -n "$image" ]; then
    mkdir -p "$dir"
    cp "$image" "$dir/$shot.png"
    cp "$work/prompt.txt" "$dir/prompt.txt"
    [ "$kind" = sheet ] || [ "$shot" = front ] || uv run --quiet "$here/crop.py" "$dir" || echo "CROP FAIL $name"
    echo "done $name"
  else
    echo "FAIL $name (log: $work/codex.log)"
  fi
}

tpose_pair() {
  local name=$1 kind=$2 desc=$3 dir=$4
  local work; work=$(mktemp -d "${TMPDIR:-/tmp}/tripo-tpose-$name.XXXX")
  local images=() ref
  for ref in $(style_refs "$kind"); do images+=(-i "$ref"); done

  cat > "$work/front_prompt.txt" <<EOF
Use your image generation tool to create exactly ONE square 1:1 image: a strict front orthographic T-pose view of ONE character isolated on pure flat white (#FFFFFF).

Subject: $desc.

Match the stylised low-poly art direction of the attached references: crisp bevelled facets, soft studio shading, saturated arcade palette, clean readable details.

POSE: Upright, symmetrical, facing straight ahead. Both arms extend strictly horizontally straight out to the sides at shoulder height forming a clean capital T: elbows and wrists straight, hands open and flat, palms down, fingers clearly separated. Legs straight, feet planted shoulder-width apart with clear whitespace between them, toes forward. Empty hands: no held weapon, bag, or prop.
CAMERA & BACKGROUND: Long-lens orthographic front view at mid-height, no perspective distortion, full body centered with even white margin on all 4 sides, pure solid #FFFFFF background with zero floor line, shadow, text, or labels.
EOF

  echo "start $name (tpose front)"
  local session_f image_f=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      "${images[@]}" - < "$work/front_prompt.txt" > "$work/front.log" 2>&1; then
    session_f=$(awk '/^session id:/ {print $3; exit}' "$work/front.log")
    image_f=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session_f" -name '*.png' -print -quit 2>/dev/null)
  fi
  if [ -z "$image_f" ]; then
    echo "FAIL $name front (log: $work/front.log)"
    return 1
  fi
  mkdir -p "$dir"
  cp "$image_f" "$dir/front.png"
  cp "$work/front_prompt.txt" "$dir/prompt_front.txt"

  cat > "$work/top_prompt.txt" <<EOF
Use your image generation tool to create exactly ONE square 1:1 image: a TRUE TOP-DOWN 90-degree orthographic view of the EXACT same character from the attached front T-pose image ($dir/front.png), pure flat white (#FFFFFF) background.

Keep every color, outfit piece, hair, and scale identical to front.png. Only the camera angle changes:
CAMERA: Directly overhead looking straight down 90 degrees with zero perspective. Show the crown/top of head (NOT the face), tops of shoulders, upper arms, backs of hands, and tips of toes peeking past the hips.
ORIENTATION & HANDS: Front of the character faces the BOTTOM edge of the image. All 5 fingers on EACH hand are spread widely apart with clear white gaps between every finger so image-to-3D keeps fingers separate and riggable. Pure #FFFFFF background, no shadows, floor, or text.
EOF

  echo "start $name (tpose top)"
  local session_t image_t=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      -i "$dir/front.png" - < "$work/top_prompt.txt" > "$work/top.log" 2>&1; then
    session_t=$(awk '/^session id:/ {print $3; exit}' "$work/top.log")
    image_t=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session_t" -name '*.png' -print -quit 2>/dev/null)
  fi
  if [ -n "$image_t" ]; then
    cp "$image_t" "$dir/top.png"
    cp "$work/top_prompt.txt" "$dir/prompt_top.txt"
    echo "done $name (tpose)"
  else
    echo "FAIL $name top (log: $work/top.log)"
  fi
}

by_name() {
  local name kind aspect desc
  IFS=$'\t' read -r name kind aspect desc < <(awk -F'\t' -v n="$1" '$1 == n' "$here/assets.tsv")
  [ -n "${name:-}" ] || { echo "unknown asset $1"; return 1; }
  board "$name" "$kind" "$aspect" "$desc"
}

export -f style_refs board tpose_pair by_name
export out refs here shot

# shellcheck disable=SC2016
{ if [ $# -gt 0 ]; then printf '%s\n' "$@"; else cut -f1 "$here/assets.tsv"; fi; } \
  | xargs -P "$jobs" -n 1 bash -c 'by_name "$1"' _
