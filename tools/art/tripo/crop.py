# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Split a 2x2 reference board into square front/right/back/left views at one shared scale.

Usage: uv run tools/art/tripo/crop.py ASSET_DIR
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

TOLERANCE = 24
MARGIN = 0.08
SIZE = 1024
VIEWS = {"front": (0, 0), "right": (0, 1), "back": (1, 0), "left": (1, 1)}


def gutter(counts: np.ndarray) -> int:
    lo, hi = int(len(counts) * 0.3), int(len(counts) * 0.7)
    return lo + int(np.argmin(counts[lo:hi]))


def background(pixels: np.ndarray) -> np.ndarray:
    corners = np.concatenate(
        [pixels[:16, :16], pixels[:16, -16:], pixels[-16:, :16], pixels[-16:, -16:]]
    )
    return np.median(corners.reshape(-1, 3), axis=0).astype(int)


def bounds(mask: np.ndarray) -> tuple[int, int, int, int]:
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        raise SystemExit("empty cell")
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def square(view: Image.Image, side: int, floor: int, fill: np.ndarray) -> Image.Image:
    canvas = Image.new("RGB", (side, side), tuple(int(c) for c in fill))
    canvas.paste(view, ((side - view.width) // 2, floor - view.height))
    return canvas.resize((SIZE, SIZE), Image.LANCZOS)


def main(asset: Path) -> None:
    board = Image.open(asset / "board.png").convert("RGB")
    pixels = np.asarray(board).astype(int)
    fill = background(pixels)
    mask = np.abs(pixels - fill).max(axis=2) > TOLERANCE

    row = gutter(mask.sum(axis=1))
    halves = [(0, row), (row, mask.shape[0])]
    views = {}
    for name, (r, c) in VIEWS.items():
        top, bottom = halves[r]
        col = gutter(mask[top:bottom].sum(axis=0))
        left, right = (0, col) if c == 0 else (col, mask.shape[1])
        x0, y0, x1, y1 = bounds(mask[top:bottom, left:right])
        views[name] = board.crop((left + x0, top + y0, left + x1, top + y1))

    longest = max(max(v.size) for v in views.values())
    tallest = max(v.height for v in views.values())
    side = int(longest * (1 + 2 * MARGIN))
    floor = (side + tallest) // 2
    for name, view in views.items():
        square(view, side, floor, fill).save(asset / f"{name}.png")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
