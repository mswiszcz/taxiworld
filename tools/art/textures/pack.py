# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Pack four greyscale surface tiles into the RGBA channels of one texture per surface group.

Each channel is the tile's luminance centred on 0.5 and scaled so its 2nd-98th percentile spread
stays within 0.4 of the mean.

Usage: uv run tools/art/textures/pack.py TILES_DIR OUT_DIR
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512
MAX_SPREAD = 0.4
LUMA = np.array([0.2126, 0.7152, 0.0722])
PACKS = {
    "walls": ("brick", "stucco", "stone_blocks", "roof_slate"),
    "ground": ("asphalt", "paving_slabs", "stone_blocks", "foliage"),
}
CHANNELS = "RGBA"


def load_tile(tiles: Path, name: str) -> np.ndarray:
    path = tiles / f"{name}.png"
    if not path.is_file():
        sys.exit(f"missing tile: {path}")
    image = Image.open(path).convert("RGB")
    if image.size != (SIZE, SIZE):
        image = image.resize((SIZE, SIZE), Image.LANCZOS)
    return np.asarray(image).astype(float) / 255


def centred(luminance: np.ndarray) -> np.ndarray:
    mean = luminance.mean()
    deviation = luminance - mean
    spread = max(abs(np.percentile(luminance, 2) - mean), abs(np.percentile(luminance, 98) - mean))
    scale = min(1, MAX_SPREAD / spread) if spread else 1
    return np.clip(0.5 + deviation * scale, 0, 1)


def pack(tiles: Path, group: str, names: tuple[str, ...]) -> np.ndarray:
    channels = []
    for letter, name in zip(CHANNELS, names):
        channel = centred(load_tile(tiles, name) @ LUMA)
        p2, p98 = np.percentile(channel, [2, 98])
        print(f"{group} {letter} {name} mean={channel.mean():.2f} p2={p2:.2f} p98={p98:.2f}")
        channels.append(channel)
    return np.stack(channels, axis=-1)


def main(tiles: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for group, names in PACKS.items():
        packed = pack(tiles, group, names)
        Image.fromarray(np.round(packed * 255).astype(np.uint8)).save(out / f"{group}_pack.png")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__.strip().splitlines()[-1])
    main(Path(sys.argv[1]), Path(sys.argv[2]))
