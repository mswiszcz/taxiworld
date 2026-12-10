#!/usr/bin/env python3
"""Pack the official parody movie posters, Codex-generated matching posters, and landmark detail tiles
into landmarks_atlas.png (2048x2048) and KTX2 mip chains (2048/1024/512).

Usage: python3 tools/art/pack_landmarks_atlas.py
"""

import os
import subprocess
import tempfile

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC_DIR = os.path.join(REPO, "tools", "art", "source", "landmarks")
ATLAS_PNG = os.path.join(REPO, "tools", "art", "source", "landmarks_atlas.png")
TEX_DIR = os.path.join(REPO, "client", "public", "textures")
KTX2_SH = os.path.join(REPO, "tools", "art", "ktx2.sh")

# Layout (2048x2048):
#   Row 0 (y=0..768):     4 portrait 512x768 movie posters (3 official server/ads + 1 Codex)
#   Row 1 (y=768..1536):  4 portrait 512x768 movie posters (Codex-generated)
#   Row 2 (y=1536..2048): 4 square 512x512 landmark detail tiles
# Each cell has a 12px edge-clamped border so mipmaps never bleed across cells.
PAD = 12
ATLAS_SIZE = 2048

RECTS = [
    ("poster_taxi_man", 0, 0, 512, 768, os.path.join(REPO, "server", "ads", "parody-taxi-man-mural.webp")),
    ("poster_taxi_odyssey", 512, 0, 512, 768, os.path.join(REPO, "server", "ads", "parody-taxi-odyssey-mural.webp")),
    ("poster_space_taxi", 1024, 0, 512, 768, os.path.join(REPO, "server", "ads", "parody-space-taxi-tall.webp")),
    ("poster_corgi_royale", 1536, 0, 512, 768, os.path.join(SRC_DIR, "poster_corgi_royale.png")),
    ("poster_jurassic_cab", 0, 768, 512, 768, os.path.join(SRC_DIR, "poster_jurassic_cab.png")),
    ("poster_iron_cabbie", 512, 768, 512, 768, os.path.join(SRC_DIR, "poster_iron_cabbie.png")),
    ("poster_thames_heist", 1024, 768, 512, 768, os.path.join(SRC_DIR, "poster_thames_heist.png")),
    ("poster_night_shift", 1536, 768, 512, 768, os.path.join(SRC_DIR, "poster_night_shift.png")),
    ("bigben_clock", 0, 1536, 512, 512, os.path.join(SRC_DIR, "bigben_clock.png")),
    ("georgian_clock", 512, 1536, 512, 512, os.path.join(SRC_DIR, "georgian_clock.png")),
    ("union_flag", 1024, 1536, 512, 512, os.path.join(SRC_DIR, "union_flag.png")),
    ("chinatown_plaque", 1536, 1536, 512, 512, os.path.join(SRC_DIR, "chinatown_plaque.png")),
]


def main():
    missing = [name for name, _, _, _, _, src in RECTS if not os.path.isfile(src)]
    if missing:
        raise SystemExit(f"Missing landmark source textures: {', '.join(missing)}")

    with tempfile.TemporaryDirectory(prefix="lm-pack-") as tmp:
        cmd = ["magick", "-size", f"{ATLAS_SIZE}x{ATLAS_SIZE}", "xc:#000000"]
        for name, x, y, w, h, src in RECTS:
            inner_w = w - 2 * PAD
            inner_h = h - 2 * PAD
            cell_png = os.path.join(tmp, f"{name}.png")
            # Force exact inner_w x inner_h fit so portrait poster titles/banners are never cropped at edges,
            # then pad PAD pixels via edge clamping so mipmaps never bleed across cells.
            subprocess.run(
                [
                    "magick",
                    src,
                    "-alpha",
                    "off",
                    "-filter",
                    "Lanczos",
                    "-resize",
                    f"{inner_w}x{inner_h}!",
                    "-virtual-pixel",
                    "edge",
                    "-set",
                    "option:distort:viewport",
                    f"{w}x{h}-{PAD}-{PAD}",
                    "-distort",
                    "SRT",
                    "0,0 1 0 0,0",
                    "+repage",
                    f"PNG24:{cell_png}",
                ],
                check=True,
            )
            cmd.extend([cell_png, "-geometry", f"+{x}+{y}", "-composite"])

        cmd.append(f"PNG24:{ATLAS_PNG}")
        subprocess.run(cmd, check=True)
        print(f"[pack_landmarks_atlas] wrote {ATLAS_PNG} ({ATLAS_SIZE}x{ATLAS_SIZE})")

    os.makedirs(TEX_DIR, exist_ok=True)
    for size in (2048, 1024, 512):
        out = os.path.join(TEX_DIR, f"landmarks_atlas-{size}.ktx2")
        if size == 2048:
            subprocess.run(
                [
                    "basisu",
                    ATLAS_PNG,
                    "-etc1s",
                    "-srgb",
                    "-quality",
                    "75",
                    "-effort",
                    "4",
                    "-mipmap",
                    "-output_file",
                    out,
                ],
                stdout=subprocess.DEVNULL,
                check=True,
            )
        else:
            subprocess.run([KTX2_SH, "color", ATLAS_PNG, out, str(size)], check=True)
        print(f"[pack_landmarks_atlas] encoded {out} ({os.path.getsize(out) / 1024:.1f} KB)")

    stale_256 = os.path.join(TEX_DIR, "landmarks_atlas-256.ktx2")
    if os.path.isfile(stale_256):
        os.remove(stale_256)
        print(f"[pack_landmarks_atlas] removed stale {stale_256}")


if __name__ == "__main__":
    main()
