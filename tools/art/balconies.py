"""Balcony kit: the instanced pieces every balcony is assembled from (see client/src/render/buildings/decor/balconies.ts).

Run: Blender --background --factory-startup --python tools/art/balconies.py -- <out_dir>
Writes one GLB per piece into <out_dir>, each one flat-shaded mesh in the facade kit's palette. Blender X is the
piece's outward normal, Y runs along it, Z is up, with z = 0 on the balcony deck. The client repeats the rail and
parapet along a balcony and around its ends and scales only the slab, so balusters and corbels keep their size:

  balcony_slab     1 x 1 m stone slab, 0.18 m thick, origin on the wall at the middle of the slab's top back edge.
                   A moulded front edge (nosing, fascia, cyma) dies into a plain soffit. White, so the client tints it
                   with the building's trim. Scaled to the balcony's depth, width and slab thickness.
  balcony_rail     a 0.5 m run of cast-iron railing on its own centre line: shaped handrail, top and bottom rails,
                   four square balusters with collars on every other one. Repeated along the front and both returns.
  balcony_corbel   a stone console under the slab: a moulded block that curls down to the wall, origin on the wall at
                   the slab's underside. White; scaled with the slab's depth.
  balcony_parapet  a 1 m run of solid rendered parapet with a raised panel and a weathered coping, on its centre line.
                   White, so the client tints it with the wall. Repeated like the rail.
"""

import os
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from citykit import _object, export, reset  # noqa: E402
from facade_kit import M, Piece  # noqa: E402

SLAB_DEPTH = 1.0
SLAB_HALF = 0.5
SLAB = 0.18
RAIL_HALF = 0.25
PARAPET_HALF = 0.5
BALUSTERS = 4
BALUSTER = 0.018
COLLAR = 0.032
HANDRAIL = (0.86, 0.92)
TOP_RAIL = (0.78, 0.8)
BOTTOM_RAIL = (0.05, 0.08)
PARAPET = 0.95
LIMIT = {
    "balcony_slab": 40,
    "balcony_rail": 90,
    "balcony_corbel": 60,
    "balcony_parapet": 60,
}


def slab_profile():
    d = SLAB_DEPTH
    return [
        (0.0, 0.0),
        (d - 0.012, 0.0),
        (d, -0.012),
        (d, -0.06),
        (d - 0.02, -0.07),
        (d - 0.02, -0.09),
        (d - 0.035, -0.11),
        (d - 0.06, -0.125),
        (d - 0.075, -0.15),
        (d - 0.08, -SLAB),
        (0.0, -SLAB),
    ]


def balcony_slab():
    piece = Piece()
    tube(piece, slab_profile(), "Y", (-SLAB_HALF, SLAB_HALF), "frame", capped=True)
    return finish(piece, "balcony_slab", cull=True)


def balcony_rail():
    piece = Piece()
    span = (-RAIL_HALF, RAIL_HALF)
    low, high = HANDRAIL
    hand = [
        (-0.03, low),
        (0.03, low),
        (0.036, low + 0.035),
        (0.02, high),
        (-0.02, high),
        (-0.036, low + 0.035),
    ]
    tube(piece, hand, "Y", span)
    tube(
        piece,
        square((0, sum(TOP_RAIL) / 2), 0.012, (TOP_RAIL[1] - TOP_RAIL[0]) / 2),
        "Y",
        span,
    )
    tube(
        piece,
        square((0, sum(BOTTOM_RAIL) / 2), 0.016, (BOTTOM_RAIL[1] - BOTTOM_RAIL[0]) / 2),
        "Y",
        span,
    )
    step = 2 * RAIL_HALF / BALUSTERS
    for k in range(BALUSTERS):
        y = -RAIL_HALF + step * (k + 0.5)
        tube(
            piece,
            square((0, y), BALUSTER / 2, BALUSTER / 2),
            "Z",
            (BOTTOM_RAIL[1], low),
        )
        if k % 2 == 0:
            tube(piece, square((0, y), COLLAR / 2, COLLAR / 2), "Z", (0.2, 0.24))
    return finish(piece, "balcony_rail", cull=False)


def balcony_corbel():
    piece = Piece()
    profile = [
        (0.0, 0.0),
        (0.5, 0.0),
        (0.5, -0.05),
        (0.47, -0.075),
        (0.42, -0.095),
        (0.36, -0.125),
        (0.3, -0.175),
        (0.245, -0.245),
        (0.2, -0.31),
        (0.16, -0.35),
        (0.12, -0.37),
        (0.1, -0.4),
        (0.06, -0.43),
        (0.0, -0.43),
    ]
    tube(piece, profile, "Y", (-0.07, 0.07), "frame", capped=True)
    piece.box((-0.09, 0.09), (-0.03, 0.0), (0.0, 0.52), "frame")
    return finish(piece, "balcony_corbel", cull=True)


def balcony_parapet():
    piece = Piece()
    span = (-PARAPET_HALF, PARAPET_HALF)
    piece.box(span, (0.0, PARAPET), (-0.05, 0.05), "sign")
    coping = [
        (-0.065, PARAPET),
        (0.065, PARAPET),
        (0.065, PARAPET + 0.035),
        (0.045, PARAPET + 0.06),
        (-0.045, PARAPET + 0.06),
        (-0.065, PARAPET + 0.035),
    ]
    tube(piece, coping, "Y", span, "sign")
    piece.box(
        (-PARAPET_HALF + 0.08, PARAPET_HALF - 0.08),
        (0.14, PARAPET - 0.12),
        (0.05, 0.065),
        "sign",
    )
    return finish(piece, "balcony_parapet", cull=False)


def square(centre, half_u, half_v):
    u, v = centre
    return [
        (u - half_u, v - half_v),
        (u + half_u, v - half_v),
        (u + half_u, v + half_v),
        (u - half_u, v + half_v),
    ]


def tube(piece, outline, axis, span, role="iron", capped=False):
    place = {
        "Y": lambda u, v, w: (u, w, v),
        "Z": lambda u, v, w: (u, v, w),
    }[axis]
    n = len(outline)
    area = sum(
        outline[j][0] * outline[(j + 1) % n][1]
        - outline[(j + 1) % n][0] * outline[j][1]
        for j in range(n)
    )
    turn = 1 if area > 0 else -1
    for j in range(n):
        (au, av), (bu, bv) = outline[j], outline[(j + 1) % n]
        facing = place(turn * (bv - av), turn * (au - bu), 0)
        piece.face(
            [
                place(au, av, span[0]),
                place(bu, bv, span[0]),
                place(bu, bv, span[1]),
                place(au, av, span[1]),
            ],
            role,
            facing,
        )
    if capped:
        for w, sign in ((span[0], -1), (span[1], 1)):
            piece.face([place(u, v, w) for u, v in outline], role, place(0, 0, sign))


def finish(piece, name, cull):
    bm = piece.bm
    if cull:
        bmesh.ops.delete(
            bm, geom=[f for f in bm.faces if f.normal.x < -0.5], context="FACES"
        )
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.triangulate(
        bm, faces=bm.faces, quad_method="FIXED", ngon_method="EAR_CLIP"
    )
    tris = len(bm.faces)
    if tris > LIMIT[name]:
        raise SystemExit(f"{name}: {tris} tris, limit {LIMIT[name]}")
    obj = _object(name, bm, None)
    for role in piece.roles:
        obj.data.materials.append(M(role))
    return obj


def main():
    for build in (balcony_slab, balcony_rail, balcony_corbel, balcony_parapet):
        reset()
        root = build()
        export(root.name, [root])


main()
