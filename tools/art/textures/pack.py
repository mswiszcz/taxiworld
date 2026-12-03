# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Pack four greyscale surface tiles into the RGBA channels of one texture per surface group.

Each channel is the tile's luminance centred on 0.5 and scaled so its 2nd-98th percentile spread
spans 0.3 either side of the mean. Each pack is then encoded as KTX2 at 512 and 256 into
client/public/textures/surface/, unless --no-encode is given.

Usage: uv run tools/art/textures/pack.py TILES_DIR OUT_DIR [--no-encode]
"""

import argparse
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[3]
KTX2_ENCODER = REPO / "tools" / "art" / "ktx2.sh"
SURFACE_DIR = REPO / "client" / "public" / "textures" / "surface"
KTX2_SIZES = (512, 256)
SIZE = 512
MAX_SPREAD = 0.3
LUMA = np.array([0.2126, 0.7152, 0.0722])
PACKS = {
    "walls": ("brick_bold", "stucco_aged", "stone_ashlar", "weathering_macro"),
    "roofs": ("roof_slate_rows", "roof_clay_tile", "lead_zinc", "roof_felt"),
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
    scale = MAX_SPREAD / spread if spread else 1
    return np.clip(0.5 + deviation * scale, 0, 1)


def pack(tiles: Path, group: str, names: tuple[str, ...]) -> np.ndarray:
    channels = []
    for letter, name in zip(CHANNELS, names):
        channel = centred(load_tile(tiles, name) @ LUMA)
        p2, p98 = np.percentile(channel, [2, 98])
        print(f"{group} {letter} {name} mean={channel.mean():.2f} p2={p2:.2f} p98={p98:.2f}")
        channels.append(channel)
    return np.stack(channels, axis=-1)


def encode(png: Path, group: str) -> None:
    for size in KTX2_SIZES:
        target = SURFACE_DIR / f"{group}-{size}.ktx2"
        subprocess.run(
            [KTX2_ENCODER, "data", png, target, str(size)],
            check=True,
        )


def main(tiles: Path, out: Path, encode_packs: bool) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for group, names in PACKS.items():
        packed = pack(tiles, group, names)
        png = out / f"{group}_pack.png"
        Image.fromarray(np.round(packed * 255).astype(np.uint8)).save(png)
        if encode_packs:
            encode(png, group)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Pack surface tiles into RGBA channel textures.")
    parser.add_argument("tiles", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--no-encode", action="store_true", help="skip the KTX2 encode step")
    args = parser.parse_args()
    main(args.tiles, args.out, encode_packs=not args.no_encode)
