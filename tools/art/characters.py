import os
import sys
from dataclasses import dataclass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import (  # noqa: E402
    Builder,
    bake_vertex_ao,
    bake_vertex_ao_groups,
    beam,
    box,
    clear_materials,
    empty,
    export,
    material,
    reset_scene,
)

SHOULDER = 1.36


def face(builder, mats, x, z, glasses):
    if glasses:
        builder.add(box((0.04, 0.34, 0.08), (x + 0.02, 0, z + 0.04)), mats["glasses"])
    else:
        for y in (0.08, -0.08):
            builder.add(box((0.03, 0.06, 0.07), (x + 0.005, y, z + 0.04)), mats["glasses"])
    builder.add(box((0.02, 0.14, 0.035), (x + 0.005, 0, z - 0.08)), mats["mouth"])
    builder.add(box((0.05, 0.06, 0.07), (x + 0.02, 0, z - 0.02)), mats["skin"])


def driver_materials():
    return {
        "skin": material("skin", "#E8B796", 0.7),
        "hair": material("hair", "#3A2A20", 0.9),
        "jacket": material("jacket", "#E94F37", 0.8),
        "pants": material("pants", "#2B2D33", 0.9),
        "glasses": material("glasses", "#141418", 0.3, 0.3),
        "mouth": material("mouth", "#5A1E1E", 0.8),
        "tweed": material("tweed", "#6B5A45", 0.95),
        "knit": material("knit", "#F4F1EA", 0.95),
    }


def driver():
    mats = driver_materials()
    root = empty("driver")
    body = Builder()
    body.add(box((0.42, 0.38, 0.16), (0.14, 0, 0.0), bevel=0.03), mats["pants"])
    body.add(box((0.28, 0.44, 0.48), (0, 0, 0.26), bevel=0.05), mats["jacket"])
    body.add(box((0.14, 0.16, 0.08), (0, 0, 0.53)), mats["skin"])
    body.add(box((0.36, 0.36, 0.34), (0.02, 0, 0.72), bevel=0.05), mats["skin"])
    body.add(box((0.3, 0.38, 0.08), (-0.02, 0, 0.88)), mats["hair"])
    body.add(box((0.1, 0.38, 0.24), (-0.15, 0, 0.78)), mats["hair"])
    face(body, mats, 0.2, 0.74, glasses=True)
    body.add(beam((0, 0.2, 0.42), (0.36, 0.14, 0.3), 0.12), mats["jacket"])
    body.add(box((0.1, 0.1, 0.1), (0.4, 0.13, 0.3)), mats["skin"])
    body.object("driver_body", root)

    arm = Builder()
    arm.add(beam((0, 0, 0), (0.06, -0.4, -0.18), 0.13), mats["jacket"])
    arm.add(box((0.13, 0.12, 0.13), (0.08, -0.47, -0.2), bevel=0.02), mats["skin"])
    arm.object("driver_arm", root, (0, -0.22, 0.42))

    cap = Builder()
    cap.add(box((0.4, 0.4, 0.1), (0.0, 0, 0.93), bevel=0.03), mats["tweed"])
    cap.add(box((0.16, 0.34, 0.03), (0.24, 0, 0.9)), mats["tweed"])
    cap.object("hat_flatcap", root)

    beanie = Builder()
    beanie.add(box((0.4, 0.4, 0.16), (0.0, 0, 0.94), bevel=0.04), mats["jacket"])
    beanie.add(box((0.42, 0.42, 0.06), (0.0, 0, 0.86)), mats["knit"])
    beanie.add(box((0.1, 0.1, 0.1), (0.0, 0, 1.06), bevel=0.02), mats["knit"])
    beanie.object("hat_beanie", root)

    spikes = Builder()
    for x, y, h in ((0.1, 0.1, 0.14), (0.1, -0.1, 0.12), (-0.05, 0.0, 0.16), (-0.08, 0.13, 0.1), (-0.08, -0.13, 0.12)):
        spikes.add(box((0.14, 0.13, h), (x, y, 0.9 + h / 2), rot=("Y", -0.35)), mats["hair"])
    spikes.object("hair_spiky", root)
    return root


def bake_driver_ao(root):
    parts = {child.name: [child] for child in root.children}
    worn = [name for name in parts if name.startswith(("hat_", "hair_"))]
    fixed = [parts[name][0] for name in parts if name not in worn]
    groups = [(fixed, fixed)] + [(parts[name], fixed + parts[name]) for name in worn]
    bake_vertex_ao_groups(groups)


@dataclass
class Look:
    skin: str
    hair: str
    pants: str
    shoes: str
    style: str
    glasses: bool = False
    bag: str | None = None
    skirt: bool = False
    width: float = 1.0
    height: float = 1.0


LOOKS = [
    Look("#F1C7A5", "#6B3E1E", "#2D3E66", "#C8553D", "spiky", glasses=True, bag="#3B4A6B"),
    Look("#8D5A3B", "#1A1A1A", "#2B2D33", "#F5F5F5", "long", skirt=True, bag="#F29BB4"),
    Look("#C99A74", "#D9B77E", "#4A4E5A", "#3A2A20", "bun", glasses=True),
    Look("#5E3A24", "#1A1A1A", "#556B2F", "#FFC21A", "cap", width=1.1),
    Look("#E8B796", "#C46B2D", "#3A3A44", "#1B1B1F", "short", height=1.06),
    Look("#F1C7A5", "#D9D9D9", "#7A5C3E", "#5B2BC2", "long", glasses=True, skirt=True),
]


def hair(builder, look, mats):
    top = 1.88 * look.height
    if look.style == "cap":
        builder.add(box((0.44, 0.44, 0.12), (0, 0, top + 0.02), bevel=0.03), mats["accent"])
        builder.add(box((0.18, 0.36, 0.03), (0.28, 0, top - 0.02)), mats["accent"])
        return
    builder.add(box((0.44, 0.44, 0.1), (-0.01, 0, top), bevel=0.03), mats["hair"])
    if look.style == "long":
        builder.add(box((0.12, 0.46, 0.5), (-0.17, 0, top - 0.25), bevel=0.03), mats["hair"])
    elif look.style == "bun":
        builder.add(box((0.16, 0.16, 0.16), (-0.12, 0, top + 0.1), bevel=0.03), mats["hair"])
        builder.add(box((0.1, 0.44, 0.24), (-0.18, 0, top - 0.14)), mats["hair"])
    elif look.style == "spiky":
        for y in (0.12, 0.0, -0.12):
            builder.add(box((0.16, 0.12, 0.14), (0.02, y, top + 0.08), rot=("Y", -0.4)), mats["hair"])
    else:
        builder.add(box((0.1, 0.44, 0.2), (-0.18, 0, top - 0.12)), mats["hair"])


def pedestrian_materials(index, look):
    return {
        "shirt": material("shirt", "#FFFFFF", 0.8),
        "skin": material(f"skin_{index}", look.skin, 0.7),
        "hair": material(f"hair_{index}", look.hair, 0.9),
        "pants": material(f"pants_{index}", look.pants, 0.85),
        "shoes": material(f"shoes_{index}", look.shoes, 0.6),
        "glasses": material("glasses", "#141418", 0.3, 0.3),
        "mouth": material("mouth", "#5A1E1E", 0.8),
        "accent": material(f"accent_{index}", look.bag or look.shoes, 0.6),
    }


def arm(name, root, side, look, mats):
    builder = Builder()
    builder.add(box((0.15, 0.14, 0.36), (0, 0, -0.16)), mats["shirt"])
    builder.add(box((0.12, 0.12, 0.26), (0, 0, -0.45)), mats["skin"])
    builder.add(box((0.13, 0.13, 0.12), (0, 0, -0.62), bevel=0.02), mats["skin"])
    if look.bag and look.skirt and side < 0:
        builder.add(box((0.24, 0.1, 0.2), (0, -0.02, -0.78), bevel=0.02), mats["accent"])
    return builder.object(name, root, (0, side * 0.29 * look.width, SHOULDER * look.height))


def pedestrian(index, look):
    mats = pedestrian_materials(index, look)
    name = f"ped{index}"
    root = empty(name)
    h, w = look.height, look.width
    body = Builder()
    for y in (0.1, -0.1):
        body.add(box((0.17, 0.16, 0.72 * h), (0, y * w, 0.42 * h)), mats["pants"])
        body.add(box((0.26, 0.17, 0.09), (0.04, y * w, 0.045)), mats["shoes"])
    if look.skirt:
        body.add(box((0.32, 0.46 * w, 0.3), (0, 0, 0.74 * h), bevel=0.03), mats["pants"])
    body.add(box((0.27, 0.44 * w, 0.62 * h), (0, 0, 1.1 * h), bevel=0.04), mats["shirt"])
    body.add(box((0.12, 0.14, 0.08), (0, 0, 1.44 * h)), mats["skin"])
    head = 1.66 * h
    body.add(box((0.4, 0.4, 0.4), (0, 0, head), bevel=0.06), mats["skin"])
    face(body, mats, 0.2, head, look.glasses)
    hair(body, look, mats)
    if look.bag and not look.skirt:
        body.add(box((0.18, 0.36, 0.42), (-0.24, 0, 1.12 * h), bevel=0.04), mats["accent"])
    body.object(f"{name}_body", root)
    arm(f"{name}_arm_l", root, 1, look, mats)
    arm(f"{name}_arm_r", root, -1, look, mats)
    return root


def build():
    reset_scene()
    clear_materials()
    root = driver()
    bake_driver_ao(root)
    export([root], "driver.glb")
    reset_scene()
    clear_materials()
    roots = [pedestrian(i, look) for i, look in enumerate(LOOKS)]
    bake_vertex_ao(roots)
    export(roots, "pedestrians.glb")


if __name__ == "__main__":
    build()
