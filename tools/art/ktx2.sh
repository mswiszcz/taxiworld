#!/usr/bin/env bash
# Usage: tools/art/ktx2.sh color|color-uastc|data IN.png OUT.ktx2 [SIZE|WIDTHxHEIGHT]
# Encodes IN.png as a mipmapped KTX2 texture with Basis Universal (basisu).
#   color: ETC1S, sRGB colour data (atlases).
#   color-uastc: UASTC LDR 4x4, sRGB colour data (the desktop prop atlas, where ETC1S shifts hues at part edges).
#   data: UASTC LDR 4x4, linear data (packed greyscale channels, resized one channel at a time).
# With SIZE, IN is first resized to SIZE x SIZE (Lanczos); WIDTHxHEIGHT resizes to that rectangle.
set -euo pipefail

usage() {
  echo "usage: $0 color|color-uastc|data IN.png OUT.ktx2 [SIZE|WIDTHxHEIGHT]" >&2
  exit 2
}

(( $# == 3 || $# == 4 )) || usage
mode=$1 input=$2 output=$3 size=${4:-}
case $mode in
  color) encoding=(-etc1s -srgb -quality 100 -effort 4) ;;
  color-uastc) encoding=(-uastc -uastc_level 2 -uastc_rdo_l 3 -srgb) ;;
  data) encoding=(-uastc -uastc_level 2 -uastc_rdo_l 3 -linear) ;;
  *) usage ;;
esac
[ -f "$input" ] || { echo "missing input: $input" >&2; exit 2; }

source_png=$input
if [ -n "$size" ]; then
  [[ $size == *x* ]] || size=${size}x${size}
  scratch=$(mktemp -d "${TMPDIR:-/tmp}/ktx2-XXXXXX")
  source_png=$scratch/source.png
  trap 'rm -rf "$scratch"' EXIT
  if [ "$mode" = data ]; then
    magick "$input" -channel RGBA -separate -virtual-pixel tile -filter Lanczos -distort Resize "${size}!" \
      -combine "PNG32:$source_png"
  else
    magick "$input" -filter Lanczos -resize "${size}!" "PNG32:$source_png"
  fi
fi

basisu "$source_png" \
  "${encoding[@]}" \
  -mipmap \
  -output_file "$output" >/dev/null
