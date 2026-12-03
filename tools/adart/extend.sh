#!/usr/bin/env bash
# Usage: tools/adart/extend.sh <id> [id ...]   e.g. tools/adart/extend.sh queens-leaf-wide
# Fits a finished parody poster (parody/src/<id>.png, gitignored) to its slot and writes
# server/ads/parody-<id>.webp at 3/4 of the slot size. A poster narrower than its slot is widened (wide) or heightened
# (mural) by Codex, which paints only the missing margins; the poster itself stays untouched.
# Each missing margin costs one Codex run; results are cached in parody/raw/<id>-<side>.png,
# delete one to paint it again. Runs outside the Claude Code sandbox (Codex needs the network).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
src="$here/parody/src"
raw="$here/parody/raw"
out=$(cd "$here/../../server/ads" && pwd)
mkdir -p "$raw"

canvas_w=1536
canvas_h=1024
overlap=48

paint() {
  local id=$1 side=$2 canvas=$3 cache=$4 work session image
  [ -f "$cache" ] && return 0
  work=$(mktemp -d "${TMPDIR:-/tmp}/adart-$id-$side.XXXX")
  cat > "$work/prompt.txt" <<EOF
Use your image generation tool to edit the attached image and create exactly ONE image, landscape 1536x1024. Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

The attached image is part of a cartoon billboard poster. The flat magenta area along its $side edge is empty canvas. Paint over the magenta so the poster continues naturally past its old $side edge: extend the background, sky, ground, patterns and any object cut by the old edge, in exactly the same style, palette and lighting.

Keep everything that is not magenta exactly as it is, in the same position and scale. Add no new text, letters, numbers, logos or signs in the new area, and keep it calm: background only, no new characters.
EOF
  echo "paint $id $side"
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" -i "$canvas" \
      - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
    session=$(awk '/^session id:/ {print $3; exit}' "$work/codex.log")
    image=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session" -name '*.png' -print -quit 2>/dev/null)
  fi
  [ -n "${image:-}" ] || { echo "FAIL $id $side (log: $work/codex.log)" >&2; return 1; }
  magick "$image" -resize "${canvas_w}x${canvas_h}!" "$cache"
}

# Widens (axis x) or heightens (axis y) the poster scaled to work size $work_w x $work_h,
# where the slot needs $full along that axis, painting $margin on each side.
grow() {
  local id=$1 axis=$2 scaled=$3 margin=$4 full=$5 work_w=$6 work_h=$7 result=$8
  local dir first second grav_first grav_second
  if [ "$axis" = x ]; then
    first=left second=right grav_first=west grav_second=east
  else
    first=top second=bottom grav_first=north grav_second=south
  fi
  local grown="$TMPDIR/adart-$id-grown.png"
  if [ "$axis" = x ]; then
    magick -size "${full}x${work_h}" xc:magenta "$scaled" -geometry "+${margin}+0" -composite "$grown"
  else
    magick -size "${work_w}x${full}" xc:magenta "$scaled" -geometry "+0+${margin}" -composite "$grown"
  fi
  for dir in "$first" "$second"; do
    local canvas="$TMPDIR/adart-$id-$dir-canvas.png" cache="$raw/$id-$dir.png" grav
    [ "$dir" = "$first" ] && grav=$grav_first || grav=$grav_second
    magick "$grown" -gravity "$grav" -crop "${canvas_w}x${canvas_h}+0+0" +repage "$canvas"
    paint "$id" "$dir" "$canvas" "$cache"
    # Keep only the painted margin plus a feathered overlap into the poster.
    local keep=$(( margin + overlap )) mask="$TMPDIR/adart-$id-$dir-mask.png" piece="$TMPDIR/adart-$id-$dir-piece.png"
    local ramp=black-white swap=()
    [ "$dir" = "$first" ] && ramp=white-black swap=(+swap)
    if [ "$axis" = x ]; then
      magick "$cache" -gravity "$grav" -crop "${keep}x${canvas_h}+0+0" +repage "$piece"
      magick -size "${canvas_h}x${overlap}" "gradient:$ramp" -rotate -90 \
        -size "${margin}x${canvas_h}" xc:white ${swap[@]+"${swap[@]}"} +append "$mask"
    else
      magick "$cache" -gravity "$grav" -crop "${canvas_w}x${keep}+0+0" +repage "$piece"
      magick -size "${canvas_w}x${overlap}" "gradient:$ramp" \
        -size "${canvas_w}x${margin}" xc:white ${swap[@]+"${swap[@]}"} -append "$mask"
    fi
    magick "$piece" "$mask" -alpha off -compose CopyOpacity -composite "$piece"
    magick "$grown" "$piece" -gravity "$grav" -compose Over -composite "$grown"
  done
  cp "$grown" "$result"
}

fit() {
  local id=$1 file="$src/$1.png" w h size work_w work_h scaled margin final
  [ -f "$file" ] || { echo "no poster $file" >&2; return 1; }
  read -r w h < <(magick identify -format '%w %h\n' "$file")
  scaled="$TMPDIR/adart-$id-scaled.png"
  final="$TMPDIR/adart-$id-final.png"
  case "$id" in
    *-wide)
      size=1536x384 work_h=$canvas_h work_w=$(( w * canvas_h / h ))
      magick "$file" -resize "${work_w}x${work_h}!" "$scaled"
      margin=$(( (4 * canvas_h - work_w) / 2 ))
      if [ "$margin" -gt 0 ]; then
        grow "$id" x "$scaled" "$margin" $(( 4 * canvas_h )) "$work_w" "$work_h" "$final"
      else
        magick "$scaled" -gravity center -crop 4:1 +repage "$final"
      fi ;;
    *-tall)
      size=384x576
      magick "$file" -gravity north -crop 2:3 +repage "$final" ;;
    *-mural)
      size=576x768 work_w=$canvas_w work_h=$(( h * canvas_w / w ))
      magick "$file" -resize "${work_w}x${work_h}!" "$scaled"
      margin=$(( (canvas_w * 4 / 3 - work_h) / 2 ))
      if [ "$margin" -gt 0 ]; then
        grow "$id" y "$scaled" "$margin" $(( canvas_w * 4 / 3 )) "$work_w" "$work_h" "$final"
      else
        magick "$scaled" -gravity north -crop 3:4 +repage "$final"
      fi ;;
    *) echo "unknown kind: $id" >&2; return 1 ;;
  esac
  magick "$final" -resize "$size!" -strip -quality 80 "$out/parody-$id.webp"
  echo "done $id"
}

for id in "$@"; do fit "$id"; done
