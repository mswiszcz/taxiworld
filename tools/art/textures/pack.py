# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "numpy>=2"]
# ///
"""Pack surface tiles into the RGB or RGBA channels of one texture per surface group.

A plain tile name fills one channel: the tile's luminance centred on 0.5 and scaled so its
2nd-98th percentile spread spans 0.3 either side of the mean. Normal(name) fills two channels with
a tangent-space normal map (X, Y) derived from the tile's joints and face shading, with
wrap-around filtering so it tiles like the colour. Each pack is then encoded as KTX2 at 512 and
256 into client/public/textures/surface/, unless --no-encode is given.

Usage: uv run tools/art/textures/pack.py TILES_DIR OUT_DIR [--no-encode]
"""

import argparse
import subprocess
import sys
from pathlib import Path
from typing import NamedTuple

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[3]
KTX2_ENCODER = REPO / "tools" / "art" / "ktx2.sh"
SURFACE_DIR = REPO / "client" / "public" / "textures" / "surface"
KTX2_SIZES = (512, 256)
SIZE = 512
MAX_SPREAD = 0.3
LUMA = np.array([0.2126, 0.7152, 0.0722])
JOINT_BLUR = 8
FACE_BLUR = 3


class Normal(NamedTuple):
    tile: str


class Relief(NamedTuple):
    joints: int
    threshold: float
    depth: float
    bevel: float
    face: float


RELIEF = {
    "brick_bold": Relief(joints=1, threshold=0.08, depth=4.0, bevel=2.5, face=12.0),
    "stone_ashlar": Relief(joints=-1, threshold=0.05, depth=2.5, bevel=1.5, face=8.0),
    "stucco_aged": Relief(joints=-1, threshold=0.14, depth=1.5, bevel=2.0, face=4.0),
}
PACKS = {
    "walls": ("brick_bold", "stucco_aged", "stone_ashlar", "weathering_macro"),
    "roofs": ("roof_slate_rows", "roof_clay_tile", "lead_zinc", "roof_felt"),
    "ground": ("asphalt", "paving_slabs", "stone_blocks", "foliage"),
    "wallrelief": (Normal("brick_bold"), Normal("stone_ashlar")),
    "walldetail": (Normal("stucco_aged"), "wall_mottle", "drip_streaks"),
    "garage": ("garage_floor", "garage_blocks", "roller_shutter"),
    "garage2": ("garage_dado", "garage_ceiling", "garage_steel"),
    "garage_markings": ("garage_hazard", "garage_baypaint", "garage_baypaint"),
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


def blur(pixels: np.ndarray, sigma: float) -> np.ndarray:
    fy = np.fft.fftfreq(pixels.shape[0])[:, None]
    fx = np.fft.fftfreq(pixels.shape[1])[None, :]
    kernel = np.exp(-2 * (np.pi * sigma) ** 2 * (fx**2 + fy**2))
    return np.real(np.fft.ifft2(np.fft.fft2(pixels) * kernel))


def height(luminance: np.ndarray, relief: Relief) -> np.ndarray:
    local = luminance - blur(luminance, JOINT_BLUR)
    body = 1 - np.clip(relief.joints * local / relief.threshold, 0, 1)
    surround = blur(luminance * body, JOINT_BLUR) / np.maximum(blur(body, JOINT_BLUR), 1e-3)
    face = blur((luminance - surround) * body, FACE_BLUR) * body
    return relief.depth * blur(body, relief.bevel) + relief.face * face


def normal_map(heights: np.ndarray) -> np.ndarray:
    across = (np.roll(heights, -1, axis=1) - np.roll(heights, 1, axis=1)) / 2
    down = (np.roll(heights, -1, axis=0) - np.roll(heights, 1, axis=0)) / 2
    normal = np.stack([-across, -down, np.ones_like(heights)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return 0.5 + 0.5 * normal[..., :2]


def channels(tiles: Path, source: str | Normal) -> np.ndarray:
    if isinstance(source, Normal):
        return normal_map(height(load_tile(tiles, source.tile) @ LUMA, RELIEF[source.tile]))
    return centred(load_tile(tiles, source) @ LUMA)[..., None]


def pack(tiles: Path, group: str, sources: tuple[str | Normal, ...]) -> np.ndarray:
    packed = np.concatenate([channels(tiles, source) for source in sources], axis=-1)
    if packed.shape[-1] not in (3, 4):
        sys.exit(f"{group}: {packed.shape[-1]} channels, expected RGB or RGBA")
    for letter, channel in zip(CHANNELS, np.moveaxis(packed, -1, 0)):
        p2, p98 = np.percentile(channel, [2, 98])
        print(f"{group} {letter} mean={channel.mean():.2f} p2={p2:.2f} p98={p98:.2f}")
    return packed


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
