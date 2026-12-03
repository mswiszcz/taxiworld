import numpy as np
import pytest

from pack import RELIEF, Relief, height, normal_map

BRICK = RELIEF["brick_bold"]
STONE = RELIEF["stone_ashlar"]


def coursed(size: int, joint: float, face: float) -> np.ndarray:
    tile = np.full((size, size), face)
    rows, cols = np.indices(tile.shape)
    tile[(rows % 16 < 3) | (cols % 32 < 3)] = joint
    return tile


class TestHeight:
    def test_light_mortar_is_recessed(self):
        heights = height(coursed(64, joint=0.95, face=0.6), BRICK)
        assert heights[1, 10] < heights[9, 10] - 1

    def test_dark_joints_are_recessed(self):
        heights = height(coursed(64, joint=0.4, face=0.8), STONE)
        assert heights[1, 10] < heights[9, 10] - 1

    def test_without_joints_stays_flat(self):
        heights = height(np.full((32, 32), 0.7), Relief(1, 0.1, 4.0, 2.0, 5.0))
        assert np.ptp(heights) == pytest.approx(0, abs=1e-9)

    def test_wraps_around_the_edges(self):
        rng = np.random.default_rng(7)
        tile = rng.random((64, 64))
        shifted = np.roll(tile, (13, 29), axis=(0, 1))
        assert np.allclose(np.roll(height(tile, BRICK), (13, 29), axis=(0, 1)), height(shifted, BRICK))


class TestNormalMap:
    def test_flat_height_faces_out(self):
        assert np.allclose(normal_map(np.zeros((8, 8))), 0.5)

    def test_rise_to_the_right_tilts_left(self):
        ramp = np.tile(np.sin(np.linspace(0, 2 * np.pi, 32, endpoint=False)), (32, 1))
        normals = normal_map(ramp)
        assert normals[5, 0, 0] < 0.5
        assert normals[5, 0, 1] == pytest.approx(0.5)

    def test_rise_down_the_rows_tilts_up(self):
        ramp = np.tile(np.sin(np.linspace(0, 2 * np.pi, 32, endpoint=False))[:, None], (1, 32))
        normals = normal_map(ramp)
        assert normals[0, 5, 1] < 0.5
        assert normals[0, 5, 0] == pytest.approx(0.5)

    def test_wraps_around_the_edges(self):
        ramp = np.tile(np.sin(np.linspace(0, 2 * np.pi, 32, endpoint=False)), (32, 1))
        normals = normal_map(ramp)
        assert normals[3, 0, 0] == pytest.approx(1 - normals[3, 16, 0])
