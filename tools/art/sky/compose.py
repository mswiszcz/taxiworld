# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Turn a raw sky image into a 2:1 equirectangular panorama.

Makes the image wrap horizontally, places it in the upper hemisphere with the horizon at the
middle row, fills the lower hemisphere with the horizon colour darkening downwards, and blends
the top rows towards their mean so the zenith does not pinch. Prints the stats the sky
is judged by.

Usage: uv run tools/art/sky/compose.py RAW.png OUT.png [WIDTH]
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

WIDTH = 2048
ZENITH_ROWS = 32
GROUND_DARKEN = 0.25


def wrap_horizontally(pixels: np.ndarray) -> np.ndarray:
    width = pixels.shape[1]
    shifted = np.roll(pixels, width // 2, axis=1)
    weight = (1 - np.abs(np.linspace(-1, 1, width)))[None, :, None]
    return pixels * weight + shifted * (1 - weight)


def equirectangular(pixels: np.ndarray, width: int) -> np.ndarray:
    height = width // 2
    strip_height = width // 4
    horizon = height // 2

    strip = np.asarray(
        Image.fromarray(wrap_horizontally(pixels).round().astype(np.uint8)).resize(
            (width, strip_height), Image.LANCZOS
        )
    ).astype(float)

    canvas = np.zeros((height, width, 3))
    canvas[horizon - strip_height : horizon] = strip

    fade = 1 - GROUND_DARKEN * np.arange(height - horizon) / (height - horizon - 1)
    canvas[horizon:] = strip[-1][None] * fade[:, None, None]

    zenith = canvas[0].mean(axis=0)
    alpha = (1 - np.arange(ZENITH_ROWS) / ZENITH_ROWS)[:, None, None]
    canvas[:ZENITH_ROWS] = canvas[:ZENITH_ROWS] * (1 - alpha) + zenith * alpha
    return canvas


def report(canvas: np.ndarray) -> None:
    height, width = canvas.shape[:2]
    horizon_row = height // 2 - 1
    edge_difference = np.abs(canvas[:, 0] - canvas[:, -1]).mean()
    print(f"size {width}x{height}")
    print(f"top 10 rows mean {canvas[:10].mean(axis=(0, 1)).round().astype(int).tolist()}")
    print(f"horizon row {horizon_row} mean {canvas[horizon_row].mean(axis=0).round().astype(int).tolist()}")
    print(f"left/right edge mean difference {edge_difference:.2f}")


def main(source: Path, target: Path, width: int) -> None:
    pixels = np.asarray(Image.open(source).convert("RGB")).astype(float)
    canvas = equirectangular(pixels, width)
    Image.fromarray(canvas.round().astype(np.uint8)).save(target)
    report(canvas)


if __name__ == "__main__":
    main(
        Path(sys.argv[1]),
        Path(sys.argv[2]),
        int(sys.argv[3]) if len(sys.argv) > 3 else WIDTH,
    )
