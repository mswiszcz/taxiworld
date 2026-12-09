#!/usr/bin/env bash
# Usage: tools/art/wide_ad_banners.sh [--only slug1,slug2] [--force]
# Generates wide horizontal 4:1 panoramic Taxiworld movie billboard banners via Codex CLI
# into tools/art/source/ads/<slug>-raw.png and crops/resizes to server/ads/<slug>-wide.webp (1536x384).
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
OUT_RAW="$HERE/source/ads"
OUT_ADS="$REPO/server/ads"
JOBS=${WIDE_AD_JOBS:-3}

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

mkdir -p "$OUT_RAW" "$OUT_ADS"

poster_for_slug() {
  case "$1" in
    parody-corgi-royale) echo "$HERE/source/landmarks/poster_corgi_royale.png" ;;
    parody-jurassic-fare) echo "$HERE/source/landmarks/poster_jurassic_cab.png" ;;
    parody-iron-cabbie) echo "$HERE/source/landmarks/poster_iron_cabbie.png" ;;
    parody-thames-heist) echo "$HERE/source/landmarks/poster_thames_heist.png" ;;
    parody-night-shift) echo "$HERE/source/landmarks/poster_night_shift.png" ;;
    *)
      echo "Unknown banner slug: $1" >&2
      return 1
      ;;
  esac
}

describe_banner() {
  case "$1" in
    parody-corgi-royale)
      cat <<'DESC'
Panoramic wide horizontal cinema billboard for "CORGI ROYALE". Left third: bold chunky 3D gold-yellow beveled title lettering "CORGI ROYALE" with dark outline above a red ribbon badge "IN THEATRES NOW". Center: the cool low-poly Royal Corgi wearing sunglasses and tuxedo bowtie leaning proudly out of a bright yellow faceted London cab speeding forward. Right third: sunlit/twilight Buckingham Palace & low-poly Royal Guardsman under sweeping golden searchlights.
DESC
      ;;
    parody-jurassic-fare)
      cat <<'DESC'
Panoramic wide horizontal cinema billboard for "JURASSIC FARE". Left third: bold chunky 3D gold-yellow beveled title lettering "JURASSIC FARE" with red extrusion above a red ribbon badge "COMING SOON". Center & right: grinning low-poly cabbie racing a bright yellow faceted London cab rightward across prehistoric jungle dirt while a roaring green low-poly T-Rex chases from behind under warm volcanic sunset palms.
DESC
      ;;
    parody-iron-cabbie)
      cat <<'DESC'
Panoramic wide horizontal cinema billboard for "THE IRON CABBIE". Left third: massive metallic 3D gold-yellow & crimson title lettering "THE IRON CABBIE" above a red ribbon badge "IN THEATRES NOW". Center: the determined low-poly mechanic-cabbie with wrench standing beside the heroic yellow-and-steel transforming taxi-mech robot (framed waist-up/chest-up so the head & chest fit cleanly inside the horizontal band). Right third: glowing dusk London Thames & Big Ben skyline.
DESC
      ;;
    parody-thames-heist)
      cat <<'DESC'
Panoramic wide horizontal cinema billboard for "THE THAMES HEIST". Left third: punchy 3D beveled gold-yellow & scarlet title lettering "THE THAMES HEIST" above a red ribbon badge "COMING SOON". Center: cool low-poly cabbie drifting a bright yellow faceted London cab across a moonlit London bridge with white tire smoke. Right third: low-poly speedboats slicing across glowing Thames ripples with Big Ben & helicopter searchlights behind.
DESC
      ;;
    parody-night-shift)
      cat <<'DESC'
Panoramic wide horizontal cinema billboard for "NIGHT SHIFT EXPRESS". Left third: bold 3D gold-yellow beveled title lettering "NIGHT SHIFT EXPRESS" above a red ribbon badge "IN THEATRES NOW". Center: focused low-poly driver blasting a bright yellow faceted London cab forward through electric blue midnight rain splashes & neon speed streaks. Right third: glowing midnight Tower Bridge & neon blue London Eye over wet reflections.
DESC
      ;;
    *)
      echo "Unknown banner slug: $1" >&2
      return 1
      ;;
  esac
}

ALL_SLUGS=(
  parody-corgi-royale
  parody-jurassic-fare
  parody-iron-cabbie
  parody-thames-heist
  parody-night-shift
)

generate_one() {
  local slug=$1
  local raw="$OUT_RAW/${slug}-raw.png"
  local webp="$OUT_ADS/${slug}-wide.webp"
  if [ "$FORCE" -eq 0 ] && [ -f "$webp" ] && [ -f "$raw" ]; then
    echo "skip $slug"
    return 0
  fi
  local poster desc work
  poster=$(poster_for_slug "$slug")
  desc=$(describe_banner "$slug")
  work=$(mktemp -d "${TMPDIR:-/tmp}/wide-ad-$slug.XXXXXX")

  magick "$OUT_ADS/parody-london-loops-wide.webp" "PNG24:$work/ref_loops.png"
  magick "$OUT_ADS/parody-royal-brew-corgi-wide.webp" "PNG24:$work/ref_brew.png"
  magick "$OUT_ADS/parody-airport-taxi-wide.webp" "PNG24:$work/ref_airport.png"

  cat > "$work/prompt.txt" <<EOF
Use your image generation tool to create exactly ONE wide horizontal landscape image (1536x1024). Do not copy, move or edit any files and run no shell commands: the caller collects the image from this session.

CRITICAL COMPOSITION RULE: The caller will crop ONLY the horizontal 4:1 panoramic middle strip of this image (from y=32% to y=70% of image height, full width 1536x384). Therefore ALL important elements — the ENTIRE movie title lettering, the ENTIRE "IN THEATRES NOW" or "COMING SOON" ribbon banner, the main character heads/faces, and the yellow London taxi — MUST sit comfortably INSIDE the middle 34% vertical band (roughly the center one-third vertically, horizontally across all 1536 px with a 4% left/right margin). Extend the sky/clouds/ground/road edges smoothly above and below that center band as safe bleed so cropping top & bottom never clips any letter, head, or roof sign.

Subject: $desc

Style rules:
- Match the exact Taxiworld faceted low-poly 3D art style, bright yellow London taxi design, character design, 3D gold-yellow beveled typography, and vibrant saturated lighting of the attached portrait movie poster AND the attached horizontal wide Taxiworld banners.
- Flat edge-to-edge graphic billboard artwork (no billboard frame, no pole, no brick wall mockup, no watermarks).
- Cleanly spelled crisp English uppercase title and ribbon text. Original parody artwork only.
EOF

  echo "start $slug"
  local session image=""
  if codex exec --skip-git-repo-check -s workspace-write -C "$work" \
      -i "$poster" \
      -i "$work/ref_loops.png" \
      -i "$work/ref_brew.png" \
      -i "$work/ref_airport.png" \
      - < "$work/prompt.txt" > "$work/codex.log" 2>&1; then
    session=$(awk '/^session id:/ {print $3; exit}' "$work/codex.log")
    if [ -n "$session" ]; then
      image=$(find "${CODEX_HOME:-$HOME/.codex}/generated_images/$session" -name '*.png' -print -quit 2>/dev/null || true)
    fi
  fi
  if [ -n "$image" ] && [ -f "$image" ]; then
    cp "$image" "$raw"
    # Crop panoramic center band (~39% of 1024px height) and resize cleanly to 1536x384 WebP (4:1)
    magick "$raw" -alpha off -gravity center -crop '100%x39%+0+0' +repage -filter Lanczos -resize '1536x384!' -quality 88 "$webp"
    echo "done $slug -> $webp"
  else
    echo "FAIL $slug (log: $work/codex.log)" >&2
    return 1
  fi
}

export OUT_RAW OUT_ADS FORCE
export -f poster_for_slug describe_banner generate_one

SELECTED=()
if [ -n "$ONLY" ]; then
  IFS=',' read -r -a SELECTED <<< "$ONLY"
else
  SELECTED=("${ALL_SLUGS[@]}")
fi

printf '%s\n' "${SELECTED[@]}" | xargs -P "$JOBS" -n 1 bash -c 'generate_one "$1"' _
