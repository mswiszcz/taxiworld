#!/usr/bin/env python3
"""Pack the 16 Codex-generated landmark detail tiles into landmarks_atlas.png and KTX2 mip chains.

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

# Exact 4x4 grid (row 0..3, col 0..3); each cell is 512x512 with 480x480 inner art + 16px clamped border.
GRID = [
    ("bigben_clock", 0, 0),
    ("georgian_clock", 0, 1),
    ("union_flag", 0, 2),
    ("bigben_frieze", 0, 3),
    ("trafalgar_relief", 1, 0),
    ("pediment_relief", 1, 1),
    ("abbey_stained_glass", 1, 2),
    ("abbey_martyrs", 1, 3),
    ("poster_taxi", 2, 0),
    ("poster_space", 2, 1),
    ("poster_dino", 2, 2),
    ("poster_spy", 2, 3),
    ("hieroglyph_strip", 3, 0),
    ("bronze_inscription", 3, 1),
    ("chinatown_plaque", 3, 2),
    ("chinatown_beam", 3, 3),
]

CELL = 512
PAD = 16
INNER = CELL - 2 * PAD
ATLAS_SIZE = CELL * 4


def main():
    missing = [name for name, _, _ in GRID if not os.path.isfile(os.path.join(SRC_DIR, f"{name}.png"))]
    if missing:
        raise SystemExit(f"Missing landmark source PNGs in {SRC_DIR}: {', '.join(missing)}")

    with tempfile.TemporaryDirectory(prefix="lm-pack-") as tmp:
        cmd = ["magick", "-size", f"{ATLAS_SIZE}x{ATLAS_SIZE}", "xc:#000000"]
        for name, row, col in GRID:
            src = os.path.join(SRC_DIR, f"{name}.png")
            cell_png = os.path.join(tmp, f"{name}.png")
            # Resize to INNER x INNER and pad PAD pixels via edge clamping so mipmaps never bleed neighbors.
            subprocess.run(
                [
                    "magick",
                    src,
                    "-alpha",
                    "off",
                    "-filter",
                    "Lanczos",
                    "-resize",
                    f"{INNER}x{INNER}!",
                    "-virtual-pixel",
                    "edge",
                    "-set",
                    "option:distort:viewport",
                    f"{CELL}x{CELL}-{PAD}-{PAD}",
                    "-distort",
                    "SRT",
                    "0,0 1 0 0,0",
                    "+repage",
                    f"PNG24:{cell_png}",
                ],
                check=True,
            )
            cmd.extend([cell_png, "-geometry", f"+{col * CELL}+{row * CELL}", "-composite"])

        cmd.append(f"PNG24:{ATLAS_PNG}")
        subprocess.run(cmd, check=True)
        print(f"[pack_landmarks_atlas] wrote {ATLAS_PNG} ({ATLAS_SIZE}x{ATLAS_SIZE})")

    os.makedirs(TEX_DIR, exist_ok=True)
    for size, mode in ((1024, "color-uastc"), (512, "color"), (256, "color")):
        out = os.path.join(TEX_DIR, f"landmarks_atlas-{size}.ktx2")
        subprocess.run([KTX2_SH, mode, ATLAS_PNG, out, str(size)], check=True)
        print(f"[pack_landmarks_atlas] encoded {out} ({os.path.getsize(out) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
