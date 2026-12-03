# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Make a texture tile seamlessly and resize it.

Blends the image with copies shifted by half its size across, down and both, weighted per axis
so the original wins in the middle and a shifted copy (whose edges are the original's continuous
centre) wins at the borders. A copy's own seam runs through the middle, where its weight is zero,
so opposite edges match and no seam is left inside.

Usage: uv run tools/art/textures/tile.py IN.png OUT.png [SIZE]
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512


def seamless(pixels: np.ndarray) -> np.ndarray:
    height, width = pixels.shape[:2]
    down = (1 - np.abs(np.linspace(-1, 1, height)))[:, None, None] ** 0.5
    across = (1 - np.abs(np.linspace(-1, 1, width)))[None, :, None] ** 0.5
    rows = np.roll(pixels, height // 2, axis=0)
    return (
        across * (down * pixels + (1 - down) * rows)
        + (1 - across) * (down * np.roll(pixels, width // 2, axis=1) + (1 - down) * np.roll(rows, width // 2, axis=1))
    )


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
