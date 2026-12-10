"""Chunky low-poly Chaos Orb 3D models (`client/public/models/chaos_orbs.glb`).

Run:
  Blender --background --factory-startup --python-exit-code 1 --python tools/art/chaos_orbs.py -- client/public/models

Exports 5 root nodes centered at (0, 0, 0) with min_z <= -0.75 m so bake_vertex_ao omits
ground-plane occlusion under floating orbs. Each root carries an optional tilted child `halo`
mesh for counter-spin animation in Three.js (`ChaosOrbBeacon`).
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import (  # noqa: E402
    bake_vertex_ao,
    box,
    clear_materials,
    cylinder,
    export,
    material,
    place,
    reset_scene,
    triangles,
)


def orb_materials():
    """Chunky sunlit arcade palette with low metalness and bright glow_* emissive accents."""
    return {
        "navy": material("navy", "#23293A", roughness=0.62, metallic=0.08),
        "steel": material("steel", "#2C3344", roughness=0.56, metallic=0.14),
        "gold": material("gold", "#FFD12A", roughness=0.32, metallic=0.20),
        "magenta": material("magenta", "#EC4899", roughness=0.42, metallic=0.06),
        "bubble_sky": material("bubble_sky", "#38BDF8", roughness=0.14, metallic=0.10),
        "bubble_aqua": material("bubble_aqua", "#A5F3FC", roughness=0.14, metallic=0.10),
        "bubble_pink": material("bubble_pink", "#F9A8D4", roughness=0.14, metallic=0.10),
        "bubble_lilac": material("bubble_lilac", "#DDD6FE", roughness=0.14, metallic=0.10),
        "foam_white": material("foam_white", "#F0F9FF", roughness=0.68, metallic=0.02),
        "basalt_dark": material("basalt_dark", "#5C5248", roughness=0.84, metallic=0.04),
        "basalt_mid": material("basalt_mid", "#7E7062", roughness=0.80, metallic=0.04),
        "glow_pink": material("glow_pink", "#FF6BB5", roughness=0.2, emission="#FF6BB5", strength=1.6),
        "glow_gold": material("glow_gold", "#FFE066", roughness=0.2, emission="#FFD12A", strength=1.6),
        "glow_red": material("glow_red", "#FF3B2F", roughness=0.2, emission="#FF3B2F", strength=1.7),
        "glow_amber": material("glow_amber", "#FFB020", roughness=0.2, emission="#FFB020", strength=1.6),
        "glow_green": material("glow_green", "#3CFF7A", roughness=0.2, emission="#3CFF7A", strength=1.6),
        "glow_orange": material("glow_orange", "#FF8A00", roughness=0.2, emission="#FF8A00", strength=1.7),
        "glow_cyan": material("glow_cyan", "#E0F7FF", roughness=0.16, emission="#7DD3FC", strength=1.6),
    }


class MeshBuilder:
    """Collects bmesh parts with EAR_CLIP triangulation and outward normals."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def add(self, part, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        idx = self.mats.index(mat)
        part.normal_update()
        ngons = [f for f in part.faces if len(f.verts) > 4]
        if ngons:
            bmesh.ops.triangulate(part, faces=ngons, quad_method="FIXED", ngon_method="EAR_CLIP")
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        vmap = {v: self.bm.verts.new(v.co) for v in part.verts}
        for face in part.faces:
            made = self.bm.faces.new([vmap[v] for v in face.verts])
            made.material_index = idx
        part.free()
        return self

    def object(self, name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
        mesh = bpy.data.meshes.new(name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.mats:
            mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = loc
        obj.rotation_euler = rot
        obj.parent = parent
        return obj


def icosphere(radius, subdivisions=1, loc=(0, 0, 0), rot=None, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return place(bm, loc, rot)


def ring_band(r_in, r_out, z_bot, z_top, segments=20, loc=(0, 0, 0)):
    bm = bmesh.new()
    step = 2 * math.pi / segments
    in_b = [bm.verts.new((r_in * math.cos(i * step), r_in * math.sin(i * step), z_bot)) for i in range(segments)]
    in_t = [bm.verts.new((r_in * math.cos(i * step), r_in * math.sin(i * step), z_top)) for i in range(segments)]
    out_b = [bm.verts.new((r_out * math.cos(i * step), r_out * math.sin(i * step), z_bot)) for i in range(segments)]
    out_t = [bm.verts.new((r_out * math.cos(i * step), r_out * math.sin(i * step), z_top)) for i in range(segments)]
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((out_b[i], out_b[j], out_t[j], out_t[i]))
        bm.faces.new((in_t[i], in_t[j], in_b[j], in_b[i]))
        bm.faces.new((in_t[i], out_t[i], out_t[j], in_t[j]))
        bm.faces.new((out_b[i], in_b[i], in_b[j], out_b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return place(bm, loc)


def star_prism(outer_r, inner_r, depth, points=5, loc=(0, 0, 0)):
    bm = bmesh.new()
    pts = []
    for i in range(points * 2):
        r = outer_r if i % 2 == 0 else inner_r
        ang = i * math.pi / points
        pts.append((r * math.cos(ang), r * math.sin(ang)))
    bot = [bm.verts.new((x, y, -depth / 2)) for x, y in pts]
    top = [bm.verts.new((x, y, depth / 2)) for x, y in pts]
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bm.normal_update()
    ngons = [f for f in bm.faces if len(f.verts) > 4]
    if ngons:
        bmesh.ops.triangulate(bm, faces=ngons, quad_method="FIXED", ngon_method="EAR_CLIP")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return place(bm, loc)


def add_halo(root, r_in, r_out, mat, tilt=(math.radians(-22), math.radians(12), 0.0)):
    hb = MeshBuilder()
    hb.add(ring_band(r_in, r_out, -0.04, 0.04, segments=20), mat)
    return hb.object("halo", parent=root, rot=tilt)


def rotate_euler(bm, rot):
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler(rot).to_matrix())
    return bm


def build_pinball_bomb(mats):
    b = MeshBuilder()
    # Chunky 10-sided arcade pinball bumper drum with bevelled navy crowns
    b.add(cylinder(0.92, 0.70, segments=10, loc=(0, 0, 0)), mats["magenta"])
    b.add(cylinder(0.92, 0.30, segments=10, loc=(0, 0, 0.50), radius_top=0.58), mats["navy"])
    b.add(cylinder(0.58, 0.30, segments=10, loc=(0, 0, -0.50), radius_top=0.92), mats["navy"])
    b.add(cylinder(0.60, 0.18, segments=10, loc=(0, 0, 0.72), radius_top=0.52), mats["gold"])
    b.add(cylinder(0.52, 0.18, segments=10, loc=(0, 0, -0.72), radius_top=0.60), mats["gold"])

    # Equatorial gold bumper collar
    b.add(cylinder(0.99, 0.22, segments=10, loc=(0, 0, 0)), mats["gold"])

    # 6 protruding glowing bumper studs in dark navy bezels
    for i in range(6):
        ang = i * math.pi / 3
        bx, by = 0.90 * math.cos(ang), 0.90 * math.sin(ang)
        sx, sy = 1.04 * math.cos(ang), 1.04 * math.sin(ang)
        bezel = rotate_euler(cylinder(0.24, 0.16, segments=8), (0, math.pi / 2, ang))
        b.add(place(bezel, (bx, by, 0)), mats["navy"])
        stud = rotate_euler(cylinder(0.17, 0.18, segments=8, radius_top=0.14), (0, math.pi / 2, ang))
        b.add(place(stud, (sx, sy, 0)), mats["glow_pink"])

    # Bold 5-point glowing gold star emblems on top & bottom caps
    b.add(star_prism(0.46, 0.21, 0.12, points=5, loc=(0, 0, 0.85)), mats["glow_gold"])
    b.add(star_prism(0.46, 0.21, 0.12, points=5, loc=(0, 0, -0.85)), mats["glow_gold"])

    root = b.object("orb_pinballBomb")
    add_halo(root, 1.24, 1.38, mats["glow_pink"])
    return root


def build_rush_hour(mats):
    b = MeshBuilder()
    # 4-sided chunky London traffic signal totem
    b.add(box((0.88, 0.88, 1.62), (0, 0, 0), bevel=0.06), mats["steel"])
    # Gold corner trim pillars (crisp rectangular strips)
    for sx in (-0.42, 0.42):
        for sy in (-0.42, 0.42):
            b.add(box((0.14, 0.14, 1.56), (sx, sy, 0)), mats["gold"])
    # Stepped base & top cap
    b.add(box((1.06, 1.06, 0.20), (0, 0, -0.82), bevel=0.04), mats["navy"])
    b.add(box((1.06, 1.06, 0.18), (0, 0, 0.84), bevel=0.04), mats["navy"])
    # Top emergency orange beacon dome
    b.add(cylinder(0.32, 0.12, segments=8, loc=(0, 0, 0.98)), mats["gold"])
    b.add(cylinder(0.26, 0.24, segments=8, loc=(0, 0, 1.12), radius_top=0.16), mats["glow_orange"])

    # 3 stacked signal lenses + hoods on all 4 faces
    lenses = [(0.46, "glow_red"), (0.0, "glow_amber"), (-0.46, "glow_green")]
    for ang in (0.0, math.pi / 2, math.pi, -math.pi / 2):
        nx, ny = math.cos(ang), math.sin(ang)
        for z_off, mat_key in lenses:
            visor = box((0.20, 0.40, 0.08), (0.50, 0, z_off + 0.17))
            b.add(rotate_euler(visor, (0, 0, ang)), mats["navy"])
            lens = rotate_euler(
                cylinder(0.16, 0.12, segments=6, radius_top=0.13),
                (0, math.pi / 2, ang),
            )
            b.add(place(lens, (nx * 0.46, ny * 0.46, z_off)), mats[mat_key])

    root = b.object("orb_rushHour")
    add_halo(root, 1.18, 1.32, mats["glow_orange"])
    return root


def build_hyper_london(mats):
    b = MeshBuilder()
    # Chunky bevelled dark navy capacitor drum with top/bottom gold collars
    b.add(cylinder(0.56, 1.30, segments=6, loc=(0, 0, 0), radius_top=0.48), mats["navy"])
    b.add(cylinder(0.62, 0.18, segments=6, loc=(0, 0, 0.72), radius_top=0.46), mats["gold"])
    b.add(cylinder(0.46, 0.18, segments=6, loc=(0, 0, -0.72), radius_top=0.62), mats["gold"])
    b.add(icosphere(0.24, subdivisions=1, loc=(0, 0, 0.90)), mats["glow_cyan"])
    b.add(icosphere(0.24, subdivisions=1, loc=(0, 0, -0.90)), mats["glow_cyan"])

    # Bold 3D zig-zag lightning bolt bisecting +/-X so the silhouette pops from every angle
    upper_arm = rotate_euler(box((1.16, 0.34, 0.76), (0, 0, 0), bevel=0.05), (0.46, 0, 0))
    b.add(place(upper_arm, (0, 0.08, 0.32)), mats["glow_gold"])
    b.add(box((1.22, 0.54, 0.22), (0, 0, 0), bevel=0.04), mats["glow_gold"])
    lower_arm = rotate_euler(box((1.16, 0.34, 0.76), (0, 0, 0), bevel=0.05), (0.46, 0, 0))
    b.add(place(lower_arm, (0, -0.08, -0.32)), mats["glow_gold"])

    # Swept twin cyan energy wings flanking +/-Y
    for side in (-1, 1):
        fin = rotate_euler(box((0.22, 0.78, 0.34), (0, 0, 0), bevel=0.05), (side * -0.38, 0, 0))
        b.add(place(fin, (0, side * 0.74, 0.14)), mats["bubble_sky"])
        edge = rotate_euler(box((0.28, 0.64, 0.12), (0, 0, 0), bevel=0.03), (side * -0.38, 0, 0))
        b.add(place(edge, (0, side * 0.76, 0.26)), mats["glow_cyan"])

    root = b.object("orb_hyperLondon")
    add_halo(root, 1.24, 1.38, mats["glow_cyan"])
    return root


def build_soap_storm(mats):
    b = MeshBuilder()
    # Cluster of 8 overlapping glossy faceted soap bubbles
    bubbles = [
        ((0.0, 0.0, 0.04), 0.76, "bubble_sky"),
        ((0.52, 0.34, 0.26), 0.48, "bubble_aqua"),
        ((-0.54, -0.28, 0.24), 0.46, "bubble_pink"),
        ((-0.34, 0.50, -0.28), 0.44, "bubble_lilac"),
        ((0.46, -0.46, -0.32), 0.45, "bubble_aqua"),
        ((0.06, 0.12, -0.58), 0.40, "bubble_sky"),
        ((-0.08, -0.14, 0.68), 0.36, "glow_cyan"),
        ((0.68, -0.06, 0.04), 0.32, "glow_cyan"),
    ]
    for pos, rad, mat_key in bubbles:
        b.add(icosphere(rad, subdivisions=1, loc=pos), mats[mat_key])

    # Frothy white suds collar around the equator
    for i in range(10):
        ang = i * 2 * math.pi / 10
        r = 0.78 + (0.08 if i % 2 == 0 else -0.04)
        z = -0.12 + 0.10 * math.sin(i * 1.7)
        b.add(icosphere(0.24, subdivisions=1, loc=(r * math.cos(ang), r * math.sin(ang), z)), mats["foam_white"])

    root = b.object("orb_soapStorm")
    add_halo(root, 1.22, 1.36, mats["glow_cyan"])
    return root


def build_earthquake(mats):
    b = MeshBuilder()
    # Bright faceted molten-amber & gold magma core
    b.add(icosphere(0.76, subdivisions=1, loc=(0, 0, 0)), mats["glow_amber"])
    b.add(
        rotate_euler(icosphere(0.80, subdivisions=1, loc=(0, 0, 0), scale=(1.04, 1.04, 0.92)), (0.4, 0.7, 0.2)),
        mats["glow_gold"],
    )

    # 6 separated chunky bevelled basalt crust plates leaving glowing magma fissures
    plates = [
        ((0.0, 0.0, 0.62), (0.94, 0.94, 0.42), (0.12, -0.10, 0.2), "basalt_mid"),
        ((0.0, 0.0, -0.64), (0.94, 0.94, 0.44), (-0.10, 0.14, 0.4), "basalt_dark"),
        ((0.68, 0.20, 0.05), (0.44, 0.84, 0.78), (0.05, 0.18, 0.15), "basalt_dark"),
        ((-0.68, -0.18, -0.04), (0.44, 0.84, 0.78), (-0.08, -0.15, 0.10), "basalt_mid"),
        ((0.18, 0.68, -0.06), (0.82, 0.42, 0.74), (-0.16, 0.06, -0.15), "basalt_mid"),
        ((-0.18, -0.68, 0.08), (0.82, 0.42, 0.74), (0.16, -0.08, 0.12), "basalt_dark"),
    ]
    for pos, sz, rot, mat_key in plates:
        chunk = box(sz, (0, 0, 0), bevel=0.09)
        b.add(place(rotate_euler(chunk, rot), pos), mats[mat_key])

    # 3 jagged outer orbiting basalt rock shards
    shards = [
        ((1.14, 0.44, 0.46), (0.34, 0.24, 0.40), (0.4, 0.6, 0.2)),
        ((-1.10, 0.48, -0.34), (0.32, 0.30, 0.36), (-0.5, 0.3, 0.7)),
        ((0.20, -1.14, 0.32), (0.36, 0.28, 0.34), (0.3, -0.4, 0.5)),
    ]
    for pos, sz, rot in shards:
        b.add(place(rotate_euler(box(sz, (0, 0, 0), bevel=0.06), rot), pos), mats["basalt_mid"])

    root = b.object("orb_earthquake")
    add_halo(root, 1.26, 1.40, mats["glow_amber"])
    return root


def main():
    reset_scene()
    clear_materials()
    mats = orb_materials()

    roots = [
        build_pinball_bomb(mats),
        build_rush_hour(mats),
        build_hyper_london(mats),
        build_soap_storm(mats),
        build_earthquake(mats),
    ]

    for root in roots:
        zs = [
            (obj.matrix_world @ Vector(c))[2]
            for obj in [root, *root.children_recursive]
            if obj.type == "MESH"
            for c in obj.bound_box
        ]
        print(f"[chaos_orbs] {root.name}: {triangles(root)} tris, z=[{min(zs):.3f}, {max(zs):.3f}]")

    bake_vertex_ao(roots, distance=0.9, samples=48, strength=0.75)
    export(roots, "chaos_orbs.glb")


if __name__ == "__main__":
    main()
