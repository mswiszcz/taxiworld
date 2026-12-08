"""3D street trims laid over the baked facade bays on street walls (see client/src/render/buildings/decor/streetTrims.ts).

Run: Blender --background --factory-startup --python tools/art/street_trims.py -- <out_dir>
Writes one GLB per trim into <out_dir>, each one flat-shaded mesh in the facade kit's palette and frame (origin at
the bottom centre on the wall plane, Blender X out of the wall, along Y, Z up; faces turned into the wall dropped):

  trim_portico.glb     Georgian door case: panelled door, fanlight, pilasters, entablature and hood, two steps on a
                       stoop reaching STOOP below the storey line, so it meets the pavement under a raised ground floor. Wide and tall enough to hide the baked ground-floor window
                       it stands on, so no baked sill or lintel shows around it.
  trim_modillions.glb  a 4 m run of modillions that sits under the corona of the drawn cornice (CORNICE in ledges.ts),
                       its z = 0 on the cornice's base; tops hidden inside the corona are left out. White, so the client tints it with the building's trim.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from citykit import export, reset  # noqa: E402
from facade_kit import BAY_HALF, Piece, arch_cap  # noqa: E402

STOOP = 1.6
DOOR_HALF = 0.55
PIER = 0.88
CASE_TOP = 3.1
FANLIGHT = (0.47, 2.5)
MODILLION = {"count": 8, "half": 0.05, "low": 0.45, "high": 0.6, "out": 0.34}


def trim_portico():
    piece = Piece()
    piece.box((-1.05, 1.05), (-STOOP, -0.12), (0.0, 0.62), "step")
    piece.box((-0.95, 0.95), (-0.12, 0.0), (0.0, 0.34), "step")
    for side in (-1, 1):
        piece.box(sorted((side * DOOR_HALF, side * PIER)), (0.0, CASE_TOP), (0.0, 0.14), "frame")
    piece.pane([(-DOOR_HALF, 0.0), (DOOR_HALF, 0.0), (DOOR_HALF, 2.45), (-DOOR_HALF, 2.45)], 0.02, "door_paint")
    piece.pane([(-DOOR_HALF, 2.45), (DOOR_HALF, 2.45), (DOOR_HALF, CASE_TOP), (-DOOR_HALF, CASE_TOP)], 0.02, "frame")
    radius, spring = FANLIGHT
    piece.pane(arch_cap(radius, spring), 0.03, "glass")
    for k in range(1, 6):
        angle = math.pi * k / 6
        dy, dz = math.cos(angle), math.sin(angle)
        ny, nz = -dz * 0.012, dy * 0.012
        piece.face(
            [
                (0.035, ny, spring + nz),
                (0.035, dy * radius + ny, spring + dz * radius + nz),
                (0.035, dy * radius - ny, spring + dz * radius - nz),
                (0.035, -ny, spring - nz),
            ],
            "frame",
            (1, 0, 0),
        )
    piece.box((-0.03, 0.03), (1.1, 1.25), (0.02, 0.08), "gold")
    piece.box((-PIER - 0.1, PIER + 0.1), (CASE_TOP, CASE_TOP + 0.22), (0.0, 0.18), "frame")
    hood = [
        (0, CASE_TOP + 0.22),
        (0.2, CASE_TOP + 0.22),
        (0.28, CASE_TOP + 0.3),
        (0.28, CASE_TOP + 0.38),
        (0, CASE_TOP + 0.38),
    ]
    piece.prism(hood, "Y", -PIER - 0.2, PIER + 0.2, "frame")
    return piece.build("trim_portico")


def trim_modillions():
    piece = Piece()
    m = MODILLION
    step = 2 * BAY_HALF / m["count"]
    for k in range(m["count"]):
        y = -BAY_HALF + step * (k + 0.5)
        left, right, low, high, out = y - m["half"], y + m["half"], m["low"], m["high"], m["out"]
        piece.face([(out, left, low), (out, right, low), (out, right, high), (out, left, high)], "frame", (1, 0, 0))
        piece.face([(0.0, left, low), (out, left, low), (out, right, low), (0.0, right, low)], "frame", (0, 0, -1))
        for side, edge in ((-1, left), (1, right)):
            piece.face(
                [(0.0, edge, low), (out, edge, low), (out, edge, high), (0.0, edge, high)], "frame", (0, side, 0)
            )
    return piece.build("trim_modillions")


def main():
    for build in (trim_portico, trim_modillions):
        reset()
        root = build()
        export(root.name, [root])


main()
