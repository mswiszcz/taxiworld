# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Turn a raw sky image into a 2:1 equirectangular panorama in camera elevations.

Row 0 is the zenith (90 degrees), row W/4 is the horizon (0 degrees): elevation e sits at row
W/4 * (1 - e/90). The raw image wraps horizontally, is pasted twice around 360 degrees with its
bottom row on the horizon, and the space above it is a gradient towards the strip's mean top
colour. Below the horizon each column takes the horizon colour, darkening downwards.

Usage: uv run tools/art/sky/compose.py RAW.png OUT.png [WIDTH]
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

WIDTH = 4096
ZENITH_ROWS = 32
GROUND_DARKEN = 0.25
CLOUD_BRIGHTNESS_GAIN = 1.15


def wrap_horizontally(pixels: np.ndarray) -> np.ndarray:
    width = pixels.shape[1]
    shifted = np.roll(pixels, width // 2, axis=1)
    weight = (1 - np.abs(np.linspace(-1, 1, width)))[None, :, None]
    return pixels * weight + shifted * (1 - weight)


def equirectangular(pixels: np.ndarray, width: int) -> np.ndarray:
    height = width // 2
    horizon = width // 4
    half = width // 2
    strip_height = round(half * pixels.shape[0] / pixels.shape[1])
    top = horizon - strip_height

    strip = np.asarray(
        Image.fromarray(wrap_horizontally(pixels).round().astype(np.uint8)).resize(
            (half, strip_height), Image.LANCZOS
        )
    ).astype(float)

    canvas = np.zeros((height, width, 3))
    canvas[top:horizon] = np.concatenate([strip, strip], axis=1)

    top_row = canvas[top]
    top_mean = top_row.mean(axis=0)
    toward_mean = (top - np.arange(top)) / top
    canvas[:top] = top_row[None] * (1 - toward_mean)[:, None, None] + top_mean * toward_mean[:, None, None]

    alpha = (1 - np.arange(ZENITH_ROWS) / ZENITH_ROWS)[:, None, None]
    canvas[:ZENITH_ROWS] = canvas[:ZENITH_ROWS] * (1 - alpha) + top_mean * alpha

    fade = 1 - GROUND_DARKEN * np.arange(height - horizon) / (height - horizon - 1)
    canvas[horizon:] = canvas[horizon - 1][None] * fade[:, None, None]
    return canvas


def elevation(row: float, width: int) -> float:
    return 90 * (1 - row / (width // 4))


def report(canvas: np.ndarray) -> None:
    height, width = canvas.shape[:2]
    horizon_row = width // 4 - 1
    edge_difference = np.abs(canvas[:, 0] - canvas[:, -1]).mean()

    sky_brightness = canvas[: width // 4].mean(axis=(1, 2))
    cloud_rows = np.flatnonzero(sky_brightness > sky_brightness[0] * CLOUD_BRIGHTNESS_GAIN)

    print(f"size {width}x{height}")
    print(f"top 10 rows mean {canvas[:10].mean(axis=(0, 1)).round().astype(int).tolist()}")
    print(f"horizon row {horizon_row} mean {canvas[horizon_row].mean(axis=0).round().astype(int).tolist()}")
    print(f"left/right edge mean difference {edge_difference:.2f}")
    if cloud_rows.size:
        high = elevation(cloud_rows.min(), width)
        low = elevation(cloud_rows.max(), width)
        print(f"cloud elevation range {low:.1f} to {high:.1f} degrees")
    else:
        print("cloud elevation range none")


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
