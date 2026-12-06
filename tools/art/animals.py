"""Taxiworld animals: blocky toy pets, birds and the mounted guard.

Run: Blender --background --factory-startup --python tools/art/animals.py -- <out_dir>
Each animal is an empty root with one mesh per animated part. A part's origin is its pivot:
<root>_body, <root>_head, <root>_tail, <root>_leg_fl/fr/rl/rr, <root>_wing_l/r.
+X front, Z up, Y left, origin on the ground (water birds at the waterline).
Material `coat` is tinted per instance; `coat_dark` is the same tint, darkened.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import (  # noqa: E402
    Builder,
    bake_vertex_ao,
    beam,
    box,
    clear_materials,
    cylinder,
    empty,
    export,
    material,
    reset_scene,
)


def mats():
    return {
        "coat": material("coat", "#FFFFFF", 0.85),
        "coat_dark": material("coat_dark", "#3A3A3A", 0.85),
        "cream": material("cream", "#F4ECDC", 0.85),
        "black": material("black", "#17171B", 0.5),
        "pink": material("pink", "#F28AA0", 0.7),
        "red": material("red", "#E2231A", 0.6),
        "eye_green": material("eye_green", "#B8E04A", 0.4),
        "fox": material("fox", "#E8742A", 0.85),
        "fox_dark": material("fox_dark", "#2A1F1C", 0.85),
        "squirrel": material("squirrel", "#8F8A84", 0.9),
        "squirrel_tail": material("squirrel_tail", "#A9A39B", 0.95),
        "pigeon": material("pigeon", "#8C95A8", 0.8),
        "pigeon_dark": material("pigeon_dark", "#4E5566", 0.8),
        "pigeon_neck": material("pigeon_neck", "#5E9A84", 0.5),
        "orange": material("orange", "#F28A1E", 0.6),
        "mallard": material("mallard", "#2E8A57", 0.45),
        "duck_breast": material("duck_breast", "#8A4E2E", 0.8),
        "duck_body": material("duck_body", "#C9C3B6", 0.85),
        "duck_tail": material("duck_tail", "#2B2B30", 0.8),
        "yellow": material("yellow", "#F2C230", 0.6),
        "swan": material("swan", "#FAFAF7", 0.75),
        "horse": material("horse", "#231C19", 0.7),
        "hoof": material("hoof", "#0F0E0E", 0.6),
        "tunic": material("tunic", "#C8102E", 0.7),
        "breeches": material("breeches", "#F1EFEA", 0.8),
        "boots": material("boots", "#101014", 0.35),
        "silver": material("silver", "#D9DEE4", 0.25, 0.6),
        "plume": material("plume", "#FFFFFF", 0.9),
        "skin": material("skin", "#E8B796", 0.7),
        "cloth": material("cloth", "#1F2A5A", 0.85),
        "gold": material("gold", "#E8B84A", 0.45, 0.3),
        "ball": material("ball", "#D7F04A", 0.7),
    }


def part(root, suffix, loc, pieces):
    builder = Builder()
    for piece, mat in pieces:
        builder.add(piece, mat)
    return builder.object(f"{root.name}_{suffix}", root, loc)


def pyramid(radius, height, loc):
    return cylinder(radius, height, segments=4, loc=loc, radius_top=0.0)


def legs(root, m, hip, spread, length, width, coat, paw, rear_x=None):
    rear_x = -hip[0] if rear_x is None else rear_x
    for name, x, y in (("fl", hip[0], spread), ("fr", hip[0], -spread), ("rl", rear_x, spread), ("rr", rear_x, -spread)):
        part(
            root,
            f"leg_{name}",
            (x, y, hip[1]),
            [
                (box((width, width, length), (0, 0, -length / 2 + 0.02)), coat),
                (box((width * 1.25, width * 1.1, 0.05), (width * 0.12, 0, -hip[1] + 0.025)), paw),
            ],
        )


def eyes(m, x, z, spread, size=0.045, mat="black"):
    return [(box((0.02, size, size), (x, y, z)), m[mat]) for y in (spread, -spread)]


def dog():
    m = mats()
    root = empty("dog")
    part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.64, 0.32, 0.3), (0, 0, 0.44), bevel=0.04), m["coat"]),
            (box((0.16, 0.26, 0.2), (0.25, 0, 0.36)), m["cream"]),
            (box((0.12, 0.33, 0.1), (-0.08, 0, 0.55)), m["coat_dark"]),
            (box((0.1, 0.33, 0.12), (0.12, 0, 0.5)), m["coat_dark"]),
            (box((0.08, 0.34, 0.08), (0.27, 0, 0.56)), m["red"]),
        ],
    )
    part(
        root,
        "head",
        (0.3, 0, 0.6),
        [
            (box((0.3, 0.28, 0.26), (0.1, 0, 0.08), bevel=0.03), m["coat"]),
            (box((0.18, 0.18, 0.13), (0.3, 0, 0.01)), m["cream"]),
            (box((0.05, 0.09, 0.07), (0.4, 0, 0.05)), m["black"]),
            (box((0.07, 0.07, 0.02), (0.3, 0, -0.065)), m["pink"]),
            (box((0.08, 0.06, 0.16), (0.04, 0.12, 0.25), rot=("X", 0.25)), m["coat_dark"]),
            (box((0.08, 0.06, 0.16), (0.04, -0.12, 0.25), rot=("X", -0.25)), m["coat_dark"]),
            *eyes(m, 0.255, 0.13, 0.07),
        ],
    )
    part(root, "tail", (-0.31, 0, 0.54), [(beam((0, 0, 0), (-0.14, 0, 0.18), 0.07), m["coat"])])
    legs(root, m, (0.2, 0.32), 0.1, 0.32, 0.1, m["coat"], m["cream"])
    return root


def cat():
    m = mats()
    root = empty("cat")
    part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.46, 0.2, 0.2), (0, 0, 0.32), bevel=0.03), m["coat"]),
            (box((0.12, 0.17, 0.12), (0.18, 0, 0.27)), m["coat_dark"]),
        ],
    )
    part(
        root,
        "head",
        (0.24, 0, 0.42),
        [
            (box((0.2, 0.24, 0.19), (0.06, 0, 0.04), bevel=0.02), m["coat"]),
            (box((0.04, 0.06, 0.04), (0.165, 0, 0.0)), m["pink"]),
            (pyramid(0.07, 0.12, (0.03, 0.08, 0.19)), m["coat"]),
            (pyramid(0.07, 0.12, (0.03, -0.08, 0.19)), m["coat"]),
            *eyes(m, 0.16, 0.06, 0.055, 0.05, "eye_green"),
        ],
    )
    part(
        root,
        "tail",
        (-0.22, 0, 0.36),
        [
            (beam((0, 0, 0), (-0.18, 0, 0.12), 0.06), m["coat"]),
            (beam((-0.17, 0, 0.11), (-0.22, 0, 0.32), 0.06), m["coat_dark"]),
        ],
    )
    legs(root, m, (0.15, 0.24), 0.06, 0.24, 0.07, m["coat"], m["coat"])
    return root


def fox():
    m = mats()
    root = empty("fox")
    part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.62, 0.26, 0.26), (0, 0, 0.46), bevel=0.03), m["fox"]),
            (box((0.16, 0.22, 0.2), (0.25, 0, 0.4)), m["cream"]),
        ],
    )
    part(
        root,
        "head",
        (0.3, 0, 0.58),
        [
            (box((0.24, 0.26, 0.22), (0.08, 0, 0.06), bevel=0.02), m["fox"]),
            (box((0.18, 0.13, 0.1), (0.27, 0, 0.0)), m["cream"]),
            (box((0.04, 0.07, 0.05), (0.37, 0, 0.03)), m["black"]),
            (pyramid(0.08, 0.16, (0.04, 0.09, 0.24)), m["fox_dark"]),
            (pyramid(0.08, 0.16, (0.04, -0.09, 0.24)), m["fox_dark"]),
            *eyes(m, 0.205, 0.11, 0.065),
        ],
    )
    part(
        root,
        "tail",
        (-0.3, 0, 0.5),
        [
            (beam((0, 0, 0), (-0.32, 0, -0.08), 0.15, 0.16), m["fox"]),
            (box((0.12, 0.13, 0.12), (-0.37, 0, -0.1)), m["cream"]),
        ],
    )
    legs(root, m, (0.2, 0.34), 0.08, 0.34, 0.08, m["fox"], m["fox_dark"])
    return root


def squirrel():
    m = mats()
    root = empty("squirrel")
    part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.24, 0.15, 0.15), (0, 0, 0.15), bevel=0.02), m["squirrel"]),
            (box((0.12, 0.12, 0.1), (0.07, 0, 0.12)), m["cream"]),
        ],
    )
    part(
        root,
        "head",
        (0.12, 0, 0.2),
        [
            (box((0.13, 0.13, 0.12), (0.05, 0, 0.03)), m["squirrel"]),
            (box((0.03, 0.04, 0.04), (0.12, 0, 0.02)), m["black"]),
            (box((0.03, 0.04, 0.07), (0.02, 0.045, 0.12)), m["squirrel"]),
            (box((0.03, 0.04, 0.07), (0.02, -0.045, 0.12)), m["squirrel"]),
            *eyes(m, 0.115, 0.06, 0.04, 0.035),
        ],
    )
    part(
        root,
        "tail",
        (-0.12, 0, 0.16),
        [
            (beam((0, 0, 0), (-0.1, 0, 0.18), 0.13, 0.13), m["squirrel_tail"]),
            (beam((-0.1, 0, 0.18), (0.0, 0, 0.36), 0.14, 0.14), m["squirrel_tail"]),
        ],
    )
    legs(root, m, (0.08, 0.1), 0.06, 0.1, 0.05, m["squirrel"], m["squirrel"])
    return root


def wings(root, m, x, z, span, chord, mat):
    for name, side in (("wing_l", 1), ("wing_r", -1)):
        part(
            root,
            name,
            (x, side * 0.08, z),
            [(box((chord, span, 0.035), (-chord * 0.25, side * span / 2, 0)), mat)],
        )


def pigeon():
    m = mats()
    root = empty("pigeon")
    part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.3, 0.18, 0.17), (0, 0, 0.18), bevel=0.02), m["pigeon"]),
            (box((0.1, 0.15, 0.12), (0.12, 0, 0.21)), m["pigeon_neck"]),
            (box((0.16, 0.13, 0.03), (-0.2, 0, 0.21), rot=("Y", 0.25)), m["pigeon_dark"]),
            (box((0.04, 0.03, 0.09), (0.03, 0.04, 0.05)), m["pink"]),
            (box((0.04, 0.03, 0.09), (0.03, -0.04, 0.05)), m["pink"]),
        ],
    )
    part(
        root,
        "head",
        (0.15, 0, 0.27),
        [
            (box((0.12, 0.11, 0.11), (0.02, 0, 0.04)), m["pigeon"]),
            (box((0.06, 0.03, 0.03), (0.1, 0, 0.03)), m["pigeon_dark"]),
            *eyes(m, 0.075, 0.06, 0.04, 0.03, "orange"),
        ],
    )
    wings(root, m, 0.02, 0.24, 0.24, 0.2, m["pigeon_dark"])
    return root


def duck():
    m = mats()
    root = empty("duck")
    part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.44, 0.26, 0.2), (0, 0, 0.06), bevel=0.03), m["duck_body"]),
            (box((0.12, 0.22, 0.16), (0.17, 0, 0.1)), m["duck_breast"]),
        ],
    )
    part(
        root,
        "head",
        (0.18, 0, 0.14),
        [
            (box((0.08, 0.09, 0.12), (0.02, 0, 0.06)), m["swan"]),
            (box((0.16, 0.13, 0.13), (0.04, 0, 0.17), bevel=0.02), m["mallard"]),
            (box((0.1, 0.08, 0.035), (0.16, 0, 0.14)), m["yellow"]),
            *eyes(m, 0.125, 0.2, 0.06, 0.03),
        ],
    )
    part(root, "tail", (-0.22, 0, 0.1), [(box((0.1, 0.14, 0.06), (-0.03, 0, 0.04), rot=("Y", -0.5)), m["duck_tail"])])
    for name, side in (("wing_l", 1), ("wing_r", -1)):
        part(
            root,
            name,
            (0.02, side * 0.12, 0.12),
            [(box((0.28, 0.2, 0.03), (-0.06, side * 0.1, 0)), m["duck_tail"])],
        )
    return root


def swan():
    m = mats()
    root = empty("swan")
    part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.74, 0.38, 0.28), (0, 0, 0.08), bevel=0.04), m["swan"]),
            (box((0.3, 0.2, 0.12), (-0.38, 0, 0.18), rot=("Y", -0.4)), m["swan"]),
        ],
    )
    part(
        root,
        "head",
        (0.3, 0, 0.18),
        [
            (beam((0, 0, 0), (0.08, 0, 0.42), 0.09), m["swan"]),
            (box((0.18, 0.1, 0.1), (0.12, 0, 0.45)), m["swan"]),
            (box((0.12, 0.06, 0.05), (0.24, 0, 0.43)), m["orange"]),
            (box((0.04, 0.07, 0.06), (0.18, 0, 0.45)), m["black"]),
        ],
    )
    for name, side in (("wing_l", 1), ("wing_r", -1)):
        part(
            root,
            name,
            (0.05, side * 0.14, 0.2),
            [(box((0.46, 0.3, 0.05), (-0.12, side * 0.15, 0)), m["swan"])],
        )
    return root


def horse():
    m = mats()
    root = empty("horse")
    body = [
        (box((1.5, 0.56, 0.62), (0, 0, 1.4)), m["horse"]),
        (box((0.95, 0.6, 0.5), (-0.05, 0, 1.38)), m["cloth"]),
        (box((0.96, 0.62, 0.06), (-0.05, 0, 1.12)), m["gold"]),
        (box((0.32, 0.5, 0.12), (-0.05, 0, 1.72)), m["boots"]),
        (box((0.5, 0.22, 0.22), (0.08, 0.24, 1.8)), m["breeches"]),
        (box((0.5, 0.22, 0.22), (0.08, -0.24, 1.8)), m["breeches"]),
        (box((0.2, 0.18, 0.6), (0.3, 0.3, 1.5)), m["boots"]),
        (box((0.2, 0.18, 0.6), (0.3, -0.3, 1.5)), m["boots"]),
        (box((0.34, 0.46, 0.6), (-0.06, 0, 2.12)), m["tunic"]),
        (box((0.12, 0.4, 0.42), (0.13, 0, 2.18)), m["silver"]),
        (beam((-0.02, 0.27, 2.36), (0.28, 0.24, 1.98), 0.12), m["tunic"]),
        (beam((-0.02, -0.27, 2.36), (0.28, -0.24, 1.98), 0.12), m["tunic"]),
        (box((0.12, 0.42, 0.1), (0.34, 0, 1.96)), m["breeches"]),
        (box((0.28, 0.28, 0.28), (-0.04, 0, 2.58)), m["skin"]),
        (box((0.03, 0.2, 0.04), (0.105, 0, 2.6)), m["black"]),
        (box((0.36, 0.34, 0.2), (-0.05, 0, 2.78)), m["silver"]),
        (box((0.18, 0.06, 0.16), (-0.05, 0, 2.94)), m["gold"]),
        (box((0.12, 0.08, 0.34), (-0.22, 0, 2.82), rot=("Y", 0.45)), m["plume"]),
    ]
    part(root, "body", (0, 0, 0), body)
    part(
        root,
        "head",
        (0.66, 0, 1.6),
        [
            (beam((0, 0, -0.05), (0.32, 0, 0.55), 0.3, 0.26), m["horse"]),
            (beam((0.2, 0, 0.62), (0.68, 0, 0.36), 0.26, 0.24), m["horse"]),
            (box((0.12, 0.27, 0.12), (0.62, 0, 0.36)), m["boots"]),
            (beam((-0.04, 0, 0.18), (0.24, 0, 0.66), 0.08, 0.06), m["hoof"]),
            (box((0.06, 0.06, 0.14), (0.26, 0.08, 0.8)), m["horse"]),
            (box((0.06, 0.06, 0.14), (0.26, -0.08, 0.8)), m["horse"]),
        ],
    )
    part(root, "tail", (-0.75, 0, 1.55), [(beam((0, 0, 0), (-0.22, 0, -0.75), 0.16, 0.14), m["hoof"])])
    for name, x, y in (("fl", 0.55, 0.18), ("fr", 0.55, -0.18), ("rl", -0.55, 0.18), ("rr", -0.55, -0.18)):
        part(
            root,
            f"leg_{name}",
            (x, y, 1.15),
            [
                (box((0.18, 0.18, 1.0), (0, 0, -0.5)), m["horse"]),
                (box((0.2, 0.2, 0.12), (0.01, 0, -1.09)), m["hoof"]),
            ],
        )
    return root


def ball():
    m = mats()
    root = empty("ball")
    part(root, "body", (0, 0, 0), [(box((0.16, 0.16, 0.16), (0, 0, 0.08), bevel=0.04), m["ball"])])
    return root


def build():
    reset_scene()
    clear_materials()
    roots = [dog(), cat(), fox(), squirrel(), pigeon(), duck(), swan(), horse(), ball()]
    bake_vertex_ao(roots)
    export(roots, "animals.glb")


if __name__ == "__main__":
    build()
