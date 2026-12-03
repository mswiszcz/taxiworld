#!/usr/bin/env bash
# Usage: tools/art/ktx2.sh srgb|linear IN.png OUT.ktx2 [SIZE]
# Encodes IN.png as a mipmapped UASTC LDR KTX2 texture with Basis Universal (basisu).
# With SIZE, IN is first resized to SIZE x SIZE (Lanczos).
set -euo pipefail

usage() {
  echo "usage: $0 srgb|linear IN.png OUT.ktx2 [SIZE]" >&2
  exit 2
}

(( $# == 3 || $# == 4 )) || usage
mode=$1 input=$2 output=$3 size=${4:-}
case $mode in
  srgb | linear) ;;
  *) usage ;;
esac
[ -f "$input" ] || { echo "missing input: $input" >&2; exit 2; }

source_png=$input
if [ -n "$size" ]; then
  source_png=$(mktemp "${TMPDIR:-/tmp}/ktx2-XXXXXX.png")
  trap 'rm -f "$source_png"' EXIT
  magick "$input" -filter Lanczos -resize "${size}x${size}!" "PNG32:$source_png"
fi

basisu "$source_png" \
  -uastc -uastc_level 2 -uastc_rdo_l 3 \
  -mipmap \
  -"$mode" \
  -output_file "$output" >/dev/null
