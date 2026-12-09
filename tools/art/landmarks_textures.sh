#!/usr/bin/env bash
# Usage: tools/art/landmarks_textures.sh [--only name1,name2] [--force]
# Generates stylized landmark detail texture tiles via Codex CLI image generation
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
Straight-on flat orthographic game texture of a classic Georgian London clock dial (St Martin-in-the-Fields / Horse Guards style): rich deep matte navy-charcoal circular clock face with gleaming metallic gold Roman numerals I through XII accurately arranged around the dial, crisp gold minute track ring, subtle inner golden sunburst rosette at the center, framed by a sculpted gilded gold outer ring bezel with dark slate corners. DO NOT draw any clock hands (3D hands sit in front).
DESC
      ;;
    union_flag)
      cat <<'DESC'
Flat edge-to-edge stylized fabric texture of the United Kingdom Union Flag filling the entire 1:1 square canvas with NO margins or pole: bold crimson red, royal navy blue, and bright clean white geometric crosses and diagonal saltires, rendered with gentle, stylized hand-painted cloth ripples and smooth light/shadow fabric folds.
DESC
      ;;
    bigben_frieze)
      cat <<'DESC'
Flat straight-on orthographic architectural frieze texture of Palace of Westminster Gothic ornamentation filling the entire square: rich horizontal Prussian-blue enameled stone panels framed above and below by gleaming gold Tudor quatrefoil moldings, heraldic crimson-and-gold shield medallions, and stylized decorative gilded Gothic lettering scrollwork motifs running evenly across the full width.
DESC
      ;;
    trafalgar_relief)
      cat <<'DESC'
Flat straight-on orthographic museum bas-relief plaque texture in patinated antique dark bronze with warm golden-bronze highlights filling the entire square: stylized 19th-century heroic naval battle bas-relief showing tall sailing ship prows, billowing canvas sails, cannon puffs, and gallant sailor silhouettes framed by a bold braided bronze border trim.
DESC
      ;;
    pediment_relief)
      cat <<'DESC'
Flat straight-on orthographic classical Portland limestone carved relief texture filling the entire square: warm cream and pale ivory sculpted classical neoclassical figures holding garlands and architectural emblems flanking a central carved heraldic crest, crisp readable hand-painted sculptural low-relief shading against a slightly darker recessed warm sandstone backing.
DESC
      ;;
    abbey_stained_glass)
      cat <<'DESC'
Flat straight-on orthographic Gothic cathedral stained-glass window texture filling the entire square: luminous jewel-toned cobalt blue, ruby crimson, emerald green, and warm amber-gold lancet glass panes divided by crisp dark-lead lines and warm cream Perpendicular Gothic stone tracery mullions, pointed trefoil cusps, and glowing quatrefoil rose tracery in the upper zone.
DESC
      ;;
    abbey_martyrs)
      cat <<'DESC'
Flat straight-on orthographic Gothic limestone architectural gallery stonework texture filling the entire square: a neat horizontal row of five pointed cream-limestone Gothic arched niches with carved trefoil gable canopies side by side, each niche housing a stylized miniature gilded golden saint statue against a shadowed dark slate-stone recess.
DESC
      ;;
    poster_taxi)
      cat <<'DESC'
Vibrant stylized vertical-composition arcade cinema poster filling the entire square edge-to-edge: bold retro poster titled "TURBO CAB" in chunky comic arcade typography at the top, featuring a chunky bright yellow retro London taxi drifting dramatically through neon-teal and coral-orange city skyline streets with dynamic motion streaks. Original stylized arcade artwork only, zero real brand logos or film trademarks.
DESC
      ;;
    poster_space)
      cat <<'DESC'
Vibrant stylized arcade sci-fi cinema poster filling the entire square edge-to-edge: bold retro poster titled "STAR DRIFT" in sleek geometric arcade typography at the top, showing a chunky crimson-and-white stylized rocket ship blasting past a giant golden-ringed turquoise planet through vivid magenta and electric-cyan cosmic clouds. Original stylized arcade artwork only, zero real brand logos or film trademarks.
DESC
      ;;
    poster_dino)
      cat <<'DESC'
Vibrant stylized arcade adventure cinema poster filling the entire square edge-to-edge: bold retro poster titled "MEGA REX" in chunky carved arcade lettering at the top, showing a dynamic emerald-green stylized T-Rex dinosaur silhouette roaring against a glowing golden-orange jungle sunset sky and silhouetted palm fronds. Original stylized arcade artwork only, zero real brand logos or film trademarks.
DESC
      ;;
    poster_spy)
      cat <<'DESC'
Vibrant stylized arcade thriller cinema poster filling the entire square edge-to-edge: bold retro poster titled "AGENT 009" in sharp gold geometric display type at the top, dramatic crimson, midnight-navy, and gold composition featuring a stylized tuxedo secret-agent silhouette inside a giant golden clockwork gear spotlight. Original stylized arcade artwork only, zero real brand logos or film trademarks.
DESC
      ;;
    hieroglyph_strip)
      cat <<'DESC'
Flat straight-on orthographic weathered rose-pink Aswan granite stone texture filling the entire square edge-to-edge: warm pinkish-terracotta speckled granite stone slab deeply carved with three neat vertical columns of bold, clearly-readable stylized ancient Egyptian hieroglyphs (ankhs, scarab beetles, falcons, oval royal cartouches, eyes, reed feathers) shaded in crisp warm dark-brown incised shadow.
DESC
      ;;
    bronze_inscription)
      cat <<'DESC'
Flat straight-on orthographic Victorian patinated verdigris-bronze commemorative plaque texture filling the entire square edge-to-edge: aged dark teal-green bronze plate with raised warm antique-gold corner rosettes and riveted frame border, an ornamental winged-sun emblem at top center, and clean stylized horizontal rows of decorative gilded engraved inscription lines across the center.
DESC
      ;;
    chinatown_plaque)
      cat <<'DESC'
Flat straight-on orthographic ceremonial Chinese Paifang signboard plaque texture filling the entire square edge-to-edge: glossy vibrant imperial crimson lacquer background framed by an ornate gleaming gold carved dragon-and-cloud border along all four sides, with bold celebratory stylized golden calligraphic emblem characters centered proudly across the scarlet field.
DESC
      ;;
    chinatown_beam)
      cat <<'DESC'
Flat straight-on orthographic traditional painted Chinese Paifang architectural crossbeam frieze texture filling the entire square edge-to-edge: rich emerald-jade green and imperial cobalt blue center fields framed by vermilion-red bands and gleaming gold trim, painted with vibrant symmetrical lotus blossoms, cloud scrolls, and swirling golden dragon-wave motifs.
DESC
      ;;
    *)
      echo "Unknown landmark tile: $1" >&2
      return 1
      ;;
  esac
}

ALL_TILES=(
  bigben_clock
  georgian_clock
  union_flag
  bigben_frieze
  trafalgar_relief
  pediment_relief
  abbey_stained_glass
  abbey_martyrs
  poster_taxi
  poster_space
  poster_dino
  poster_spy
  hieroglyph_strip
  bronze_inscription
  chinatown_plaque
  chinatown_beam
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
  echo "start $name"
  local session image=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      -i "$REF" - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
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

export OUT REF FORCE
export -f describe_tile generate_one

SELECTED=()
if [ -n "$ONLY" ]; then
  IFS=',' read -r -a SELECTED <<< "$ONLY"
else
  SELECTED=("${ALL_TILES[@]}")
fi

printf '%s\n' "${SELECTED[@]}" | xargs -P "$JOBS" -n 1 bash -c 'generate_one "$1"' _
