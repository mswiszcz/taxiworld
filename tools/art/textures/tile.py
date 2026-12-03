# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Make a texture tile seamlessly and resize it.

Blends the image with a copy shifted by half its size, weighted so the original wins in the
middle and the shifted copy (whose edges are the original's continuous centre) wins at the
borders, so opposite edges match.

Usage: uv run tools/art/textures/tile.py IN.png OUT.png [SIZE]
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512


def seamless(pixels: np.ndarray) -> np.ndarray:
    height, width = pixels.shape[:2]
    shifted = np.roll(pixels, (height // 2, width // 2), axis=(0, 1))
    ys = 1 - np.abs(np.linspace(-1, 1, height))
    xs = 1 - np.abs(np.linspace(-1, 1, width))
    weight = np.minimum.outer(ys, xs)[..., None] ** 0.5
    return pixels * weight + shifted * (1 - weight)


def main(source: Path, target: Path, size: int) -> None:
    pixels = np.asarray(Image.open(source).convert("RGB")).astype(float)
    tiled = Image.fromarray(seamless(pixels).round().astype(np.uint8))
    tiled.resize((size, size), Image.LANCZOS).save(target)


if __name__ == "__main__":
    main(
        Path(sys.argv[1]),
        Path(sys.argv[2]),
        int(sys.argv[3]) if len(sys.argv) > 3 else SIZE,
    )
