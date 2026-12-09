"""Packs raw imagegen vinyl silhouettes and garage posters into shipped game assets using ImageMagick.

Usage:
  python3 tools/art/build_vinyl_atlas.py

Inputs:
  tools/art/source/vinyls/*.png         (black silhouette on white background)
  tools/art/source/garage_posters/*.png (poster_tuning.png, poster_speed.png)

Outputs:
  client/public/vinyls/vinyl_atlas.png  (2048x2048 RGBA: white RGB + clean anti-aliased alpha)
  shared/src/vinylAtlas.json            (grid coordinates for client & UI)
  tools/art/source/garage_posters.png   (1024x1024 RGB side-by-side poster atlas)
  client/public/textures/garage_posters-{1024,512}.ktx2
"""

import json
import os
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VINYL_DIR = os.path.join(ROOT, "tools", "art", "source", "vinyls")
POSTER_DIR = os.path.join(ROOT, "tools", "art", "source", "garage_posters")
ATLAS_OUT = os.path.join(ROOT, "client", "public", "vinyls", "vinyl_atlas.png")
JSON_OUT = os.path.join(ROOT, "shared", "src", "vinylAtlas.json")
POSTER_PNG = os.path.join(ROOT, "tools", "art", "source", "garage_posters.png")
TEX_DIR = os.path.join(ROOT, "client", "public", "textures")
KTX2_SH = os.path.join(ROOT, "tools", "art", "ktx2.sh")

VINYL_SPECS = [
    ("mwHero", "mw_hero.png"),
    ("inferno", "tribal_flame.png"),
    ("dragon", "drift_dragon.png"),
    ("razor", "razor_claw.png"),
    ("graffiti", "street_graffiti.png"),
    ("hexCarbon", "carbon_hex.png"),
    ("voltage", "voltage.png"),
    ("crownApex", "crown_apex.png"),
]

COLS = 2
ROWS = 4
CELL_W = 1024
CELL_H = 512
INNER_W = 960
INNER_H = 468


def process_vinyl_cell(src: str, dest: str) -> None:
    """Extracts black-on-white silhouette into white RGB + crisp anti-aliased alpha inside 1024x512 cell."""
    subprocess.run(
        [
            "magick",
            src,
            "-colorspace",
            "Gray",
            "-negate",
            "-level",
            "12%,65%",
            "-fuzz",
            "4%",
            "-trim",
            "+repage",
            "-filter",
            "Lanczos",
            "-resize",
            f"{INNER_W}x{INNER_H}",
            "-unsharp",
            "0x0.9+0.85+0.02",
            "-gravity",
            "center",
            "-background",
            "black",
            "-extent",
            f"{CELL_W}x{CELL_H}",
            "(",
            "+clone",
            "-evaluate",
            "set",
            "100%",
            ")",
            "+swap",
            "-compose",
            "CopyOpacity",
            "-composite",
            f"PNG32:{dest}",
        ],
        check=True,
    )


def build_vinyls() -> None:
    os.makedirs(os.path.dirname(ATLAS_OUT), exist_ok=True)
    cells = {}
    with tempfile.TemporaryDirectory() as tmp:
        cell_paths = []
        for index, (key, filename) in enumerate(VINYL_SPECS):
            src = os.path.join(VINYL_DIR, filename)
            if not os.path.isfile(src):
                raise FileNotFoundError(f"Missing vinyl source image: {src}")
            cell_path = os.path.join(tmp, f"cell_{index}.png")
            process_vinyl_cell(src, cell_path)
            cell_paths.append(cell_path)
            cells[key] = {"col": index % COLS, "row": index // COLS}

        subprocess.run(
            [
                "magick",
                "montage",
                *cell_paths,
                "-tile",
                f"{COLS}x{ROWS}",
                "-geometry",
                f"{CELL_W}x{CELL_H}+0+0",
                "-background",
                "none",
                f"PNG32:{ATLAS_OUT}",
            ],
            check=True,
        )

    with open(JSON_OUT, "w", encoding="utf8") as f:
        json.dump({"cols": COLS, "rows": ROWS, "cells": cells}, f, indent=2)
        f.write("\n")
    print(f"wrote {ATLAS_OUT} ({os.path.getsize(ATLAS_OUT)} bytes) and {JSON_OUT}")


def build_posters() -> None:
    p1 = os.path.join(POSTER_DIR, "poster_tuning.png")
    p2 = os.path.join(POSTER_DIR, "poster_speed.png")
    if not (os.path.isfile(p1) and os.path.isfile(p2)):
        raise FileNotFoundError("Missing garage poster source images")
    os.makedirs(os.path.dirname(POSTER_PNG), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        c1 = os.path.join(tmp, "p1.png")
        c2 = os.path.join(tmp, "p2.png")
        for src, dst in ((p1, c1), (p2, c2)):
            subprocess.run(
                [
                    "magick",
                    src,
                    "-filter",
                    "Lanczos",
                    "-resize",
                    "512x1024^",
                    "-gravity",
                    "center",
                    "-extent",
                    "512x1024",
                    f"PNG24:{dst}",
                ],
                check=True,
            )
        subprocess.run(
            ["magick", c1, c2, "+append", f"PNG24:{POSTER_PNG}"],
            check=True,
        )
    os.makedirs(TEX_DIR, exist_ok=True)
    for size in (1024, 512):
        out_ktx2 = os.path.join(TEX_DIR, f"garage_posters-{size}.ktx2")
        subprocess.run([KTX2_SH, "color", POSTER_PNG, out_ktx2, str(size)], check=True)
        print(f"wrote {out_ktx2} ({os.path.getsize(out_ktx2)} bytes)")


if __name__ == "__main__":
    build_vinyls()
    build_posters()
