#!/usr/bin/env bash
# Usage: tools/art/landmarks_textures.sh [--only name1,name2] [--force]
# Generates stylized landmark detail texture tiles and Taxiworld-matched cinema posters via Codex CLI
# into tools/art/source/landmarks/<name>.png.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
OUT="$HERE/source/landmarks"
REF="$REPO/docs/gdd/reference/london-pickup.png"
JOBS=${LANDMARK_TEX_JOBS:-4}

ONLY=""
FORCE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --only)
      ONLY="${2:-}"
      shift 2
      ;;
    --force)
      FORCE=1
      shift
      ;;
    *)
      if [ -z "$ONLY" ]; then
        ONLY="$1"
      else
        ONLY="$ONLY,$1"
      fi
      shift
      ;;
  esac
done

mkdir -p "$OUT"

describe_tile() {
  case "$1" in
    bigben_clock)
      cat <<'DESC'
Straight-on flat orthographic architectural game texture of Big Ben's iconic London clock dial filling a circle centered in the 1:1 square: warm glowing opal-cream dial glass with crisp dark Prussian-blue Roman numerals I, II, III, IV, V, VI, VII, VIII, IX, X, XI, XII arranged accurately in a circle inside a bold Prussian-blue minute track, an intricate inner Gothic quatrefoil rose ironwork ring, rich gleaming gold brass outer bezel and ornate gilded Gothic corner spandrels filling the four midnight-navy corners. DO NOT draw any clock hands (the 3D clock hands sit separately in front of the dial).
DESC
      ;;
    georgian_clock)
      cat <<'DESC'
Straight-on flat orthographic game texture of a classic Georgian London clock dial (St Martin-in-the-Fields / Horse Guards style): rich deep matte navy-charcoal circular clock face with gleaming metallic gold Roman numerals I through XII accurately arranged around the dial, crisp gold minute track ring, subtle inner golden sunburst rosette at the center, framed by a sculpted gilded gold outer ring bezel with dark slate corners. DO NOT draw any clock hands (the 3D hands sit in front).
DESC
      ;;
    union_flag)
      cat <<'DESC'
Flat edge-to-edge stylized fabric texture of the United Kingdom Union Flag filling the entire 1:1 square canvas with NO margins or pole: bold crimson red, royal navy blue, and bright clean white geometric crosses and diagonal saltires, rendered with gentle, stylized hand-painted cloth ripples and smooth light/shadow fabric folds.
DESC
      ;;
    chinatown_plaque)
      cat <<'DESC'
Flat straight-on orthographic ceremonial Chinese Paifang signboard plaque texture filling the entire square edge-to-edge: glossy vibrant imperial crimson lacquer background framed by an ornate gleaming gold carved dragon-and-cloud border along all four sides, with bold celebratory stylized golden calligraphic emblem characters centered proudly across the scarlet field.
DESC
      ;;
    poster_corgi_royale)
      cat <<'DESC'
Vertical 2:3 cinema movie poster in the exact Taxiworld faceted low-poly 3D style of the attached official posters. Title "CORGI ROYALE" in chunky bold 3D gold-yellow beveled lettering with dark outline at the top; red ribbon banner "IN THEATRES NOW" near the bottom. Hero scene: a cool low-poly Royal Corgi wearing tiny black sunglasses and a tuxedo bowtie driving and leaning out of a sleek bright-yellow faceted low-poly London taxi racing past a dramatic twilight Buckingham Palace and Royal Guardsman (matching the attached Royal Guard/corgi ad style), with golden searchlights and dramatic spy-action cinema lighting.
DESC
      ;;
    poster_jurassic_cab)
      cat <<'DESC'
Vertical 2:3 cinema movie poster matching the attached official Taxiworld posters. Title "JURASSIC FARE" in bold 3D carved gold-yellow beveled lettering at the top; red ribbon banner "COMING SOON" near the bottom. Hero scene: a grinning low-poly cabbie in a chunky bright-yellow faceted low-poly London taxi swerving dramatically past a huge playful faceted low-poly green T-Rex dinosaur roaring among glowing sunset palms and prehistoric cliffs, vibrant golden-amber and emerald cinema palette.
DESC
      ;;
    poster_iron_cabbie)
      cat <<'DESC'
Vertical 2:3 cinema movie poster matching the attached official Taxiworld posters. Title "THE IRON CABBIE" in massive metallic gold-yellow and crimson 3D beveled lettering at the top; red ribbon banner "IN THEATRES NOW" near the bottom. Hero scene: a heroic giant faceted low-poly yellow-and-steel transforming taxi-mech robot standing proudly alongside a determined low-poly mechanic-cabbie (matching the attached mechanic ad style) over a dramatic dusk London skyline with Big Ben and glowing cyan-gold rim lights.
DESC
      ;;
    poster_thames_heist)
      cat <<'DESC'
Vertical 2:3 cinema movie poster matching the attached official Taxiworld posters. Title "THE THAMES HEIST" in punchy 3D beveled gold-yellow and scarlet lettering at the top; red ribbon banner "COMING SOON" near the bottom. Hero scene: a determined low-poly cabbie drifting a bright-yellow faceted low-poly London taxi across a glowing moonlit London bridge while low-poly speedboats spray water on the Thames below under sweeping golden helicopter searchlights.
DESC
      ;;
    poster_night_shift)
      cat <<'DESC'
Vertical 2:3 cinema movie poster matching the attached official Taxiworld posters. Title "NIGHT SHIFT EXPRESS" in bold 3D gold-yellow beveled lettering at the top; red ribbon banner "IN THEATRES NOW" near the bottom. Hero scene: a speeding faceted low-poly bright-yellow London taxi bursting forward through neon-lit rainy London streets at midnight with glowing headlights, dynamic cyan and amber motion streaks, and a cool low-poly driver gripping the wheel with Tower Bridge and London Eye silhouettes behind.
DESC
      ;;
    *)
      echo "Unknown landmark tile: $1" >&2
      return 1
      ;;
  esac
}

refs_for_tile() {
  case "$1" in
    poster_corgi_royale)
      printf '%s\n' \
        "$REPO/server/ads/parody-taxi-man-mural.webp" \
        "$REPO/server/ads/parody-taxi-odyssey-mural.webp" \
        "$REPO/server/ads/parody-space-taxi-tall.webp" \
        "$REPO/server/ads/parody-london-loops-mural.webp"
      ;;
    poster_jurassic_cab)
      printf '%s\n' \
        "$REPO/server/ads/parody-taxi-odyssey-mural.webp" \
        "$REPO/server/ads/parody-space-taxi-tall.webp" \
        "$REPO/server/ads/parody-taxi-man-mural.webp" \
        "$REPO/server/ads/parody-airport-taxi-mural.webp"
      ;;
    poster_iron_cabbie)
      printf '%s\n' \
        "$REPO/server/ads/parody-taxi-man-mural.webp" \
        "$REPO/server/ads/parody-space-taxi-tall.webp" \
        "$REPO/server/ads/parody-taxi-odyssey-mural.webp" \
        "$REPO/server/ads/parody-taxi-repair-shop-mural.webp"
      ;;
    poster_thames_heist)
      printf '%s\n' \
        "$REPO/server/ads/parody-taxi-man-mural.webp" \
        "$REPO/server/ads/parody-taxi-odyssey-mural.webp" \
        "$REPO/server/ads/parody-space-taxi-tall.webp" \
        "$REPO/server/ads/parody-airport-taxi-mural.webp"
      ;;
    poster_night_shift)
      printf '%s\n' \
        "$REPO/server/ads/parody-taxi-man-mural.webp" \
        "$REPO/server/ads/parody-taxi-odyssey-mural.webp" \
        "$REPO/server/ads/parody-space-taxi-tall.webp" \
        "$REPO/server/ads/parody-london-loops-mural.webp"
      ;;
  esac
}

ALL_TILES=(
  bigben_clock
  georgian_clock
  union_flag
  chinatown_plaque
  poster_corgi_royale
  poster_jurassic_cab
  poster_iron_cabbie
  poster_thames_heist
  poster_night_shift
)

generate_one() {
  local name=$1
  local target="$OUT/$name.png"
  if [ "$FORCE" -eq 0 ] && [ -f "$target" ]; then
    echo "skip $name"
    return 0
  fi
  local desc
  desc=$(describe_tile "$name")
  local work
  work=$(mktemp -d "${TMPDIR:-/tmp}/lm-tex-$name.XXXXXX")

  local ref_flags=(-i "$REF")
  local idx=0
  while IFS= read -r extra; do
    [ -n "$extra" ] || continue
    if [[ "$extra" == *.webp ]]; then
      local conv="$work/ref_${idx}.png"
      magick "$extra" "PNG24:$conv"
      ref_flags+=(-i "$conv")
    else
      ref_flags+=(-i "$extra")
    fi
    idx=$((idx + 1))
  done < <(refs_for_tile "$name")

  if [[ "$name" == poster_* ]]; then
    cat > "$work/prompt.txt" <<EOF
Use your image generation tool to create exactly ONE image (1024x1536 vertical 2:3 portrait). Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

A vertical 2:3 portrait cinema movie poster (1024x1536).
Subject: $desc

Critical framing & style rules:
- Match the exact art direction, faceted low-poly 3D characters, chunky bright-yellow London taxi models, bold 3D gold-yellow beveled movie title typography, vibrant saturated cinema lighting, and red "IN THEATRES NOW" / "COMING SOON" ribbon banners of the attached official Taxiworld poster references.
- Fill the ENTIRE 2:3 vertical portrait frame edge-to-edge (no cinema wall, no poster mockup, no outer border or margin, no perspective skew, no watermarks).
- Keep all title letters and ribbon text cleanly spelled in crisp uppercase English with at least 6% safe margin inside all four edges so nothing can ever be clipped.
- Original parody artwork only: do NOT include real copyrighted company logos, brand marks, or real movie trademarks.
EOF
  else
    cat > "$work/prompt.txt" <<EOF
Use your image generation tool to create exactly ONE image. Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

A 1024x1024 square architectural detail game texture tile.
Subject: $desc

Critical framing & style rules:
- Fill the ENTIRE 1:1 square edge-to-edge with the surface/artwork itself (no perspective angle, no 3D box/room scene, no outer tabletop or sky background, no frame margins unless part of the tile border itself, no watermarks).
- Match the crisp, bright, stylized hand-painted low-poly arcade aesthetic of the attached game reference screenshot: bold readable shapes, rich saturated palette, smooth clean shading, not noisy or photorealistic.
- Flat even front-on orthographic view with subtle built-in artistic relief shading only (no harsh directional cast shadow across the canvas).
- Original artwork only: do NOT include real copyrighted company logos, brand marks, or real movie trademarks.
EOF
  fi

  echo "start $name (${#ref_flags[@]} args)"
  local session image=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      "${ref_flags[@]}" - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
    session=$(awk '/^session id:/ {print $3; exit}' "$work/codex.log")
    if [ -n "$session" ]; then
      image=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session" -name '*.png' -print -quit 2>/dev/null || true)
    fi
  fi
  if [ -n "$image" ] && [ -f "$image" ]; then
    cp "$image" "$target"
    echo "done $name -> $target"
  else
    echo "FAIL $name (log: $work/codex.log)" >&2
    return 1
  fi
}

export OUT REF REPO FORCE
export -f describe_tile refs_for_tile generate_one

SELECTED=()
if [ -n "$ONLY" ]; then
  IFS=',' read -r -a SELECTED <<< "$ONLY"
else
  SELECTED=("${ALL_TILES[@]}")
fi

printf '%s\n' "${SELECTED[@]}" | xargs -P "$JOBS" -n 1 bash -c 'generate_one "$1"' _
