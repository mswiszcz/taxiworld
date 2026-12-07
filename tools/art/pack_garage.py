"""Workshop dressing for the garage scene from the Poly Pro Universe pack's interior items.

Run: Blender --background --factory-startup --python tools/art/pack_garage.py -- <models_dir> <pack_src>

Writes `<models_dir>/garage_set.glb`: one root node per item in `ITEMS`, at real scale, its footprint centred on the
origin, its lowest point at z = 0 and its front facing -Y (+Z in three.js), so the client turns it to face the room.
Every item is textured from the pack's `T_SimpligonUniverse_01_A` atlas, which the game does not ship: each face moves
to the nearest flat swatch of the shipped props atlas `T_SimpligonUniverse_02_A_01` (`pack_props-*.ktx2`), as
`pack_props.py` does. Items made of several pack models list each piece with its quarter turns and the offset of its
footprint centre and base. `hung` items
(wall boards) keep their downward faces; the rest lose the faces lying on the floor. Each item is fitted to its own
triangle cap, and the whole set to `SET_TRIS`.
"""

import math
import os
import sys
from typing import NamedTuple

import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import bake_vertex_ao, export  # noqa: E402
from pack_props import (  # noqa: E402
    ATLAS,
    EMISSION,
    LIT,
    OTHER_ATLAS,
    Part,
    centre,
    drop_ground_faces,
    fit_budget,
    glow_faces,
    import_fbx,
    load_rgb,
    materials,
    part,
    settle_uvs,
    stand,
    transform,
    tris,
)

SHOP = "Interiors/Shop/SM_Props_Interior_Shop_"
GENERIC = "Interiors/Generic/SM_Props_Interior_Generic_"
CARTON = f"{GENERIC}Warehouse_Carton_Box.fbx"
OWN_EMISSION = "Textures/T_SimpligonUniverse_01_Emissive.png"


class Piece(NamedTuple):
    path: str
    at: tuple = (0.0, 0.0, 0.0)
    turn: int = 0


class Item(NamedTuple):
    pieces: tuple
    cap: int
    turn: int = 0
    """Quarter turns of the joined item so its front faces -Y."""
    hung: bool = False
    glows: bool = False


ITEMS = {
    "car_lift": Item((Piece(f"{SHOP}AutoRepair_CarLift_01.fbx"),), 600),
    "parts_rack": Item((Piece(f"{SHOP}AutoRepair_Rack_Preset.fbx"),), 3000),
    "tyre_stand": Item((Piece(f"{SHOP}AutoRepair_TireStand.fbx"),), 2200),
    "tool_board": Item((Piece(f"{SHOP}AutoRepair_Tools_Preset.fbx"),), 1800, hung=True),
    "tool_chest": Item((Piece(f"{SHOP}AutoRepair_ToolBox.fbx"),), 1200),
    "wheel_balancer": Item((Piece(f"{SHOP}AutoRepair_WheelBalancer.fbx"),), 940),
    "tyre_changer": Item((Piece(f"{SHOP}AutoRepair_Equipment.fbx"),), 890),
    "work_bench": Item((Piece(f"{SHOP}Restaurant_Kitchen_WorkTable_02.fbx"),), 150),
    "storage_rack": Item(
        (
            Piece(f"{GENERIC}Warehouse_Rack.fbx"),
            Piece(CARTON, (-0.65, 0.0, 0.2)),
            Piece(CARTON, (0.65, 0.0, 0.2)),
            Piece(CARTON, (0.6, 0.0, 1.4)),
            Piece(CARTON, (-0.6, 0.0, 2.6)),
        ),
        470,
    ),
    "pallet_stack": Item(
        (
            Piece(f"{GENERIC}Warehouse_Pallet.fbx"),
            Piece(CARTON, (0.0, 0.0, 0.16)),
            Piece(f"{GENERIC}Warehouse_Carton_Box_02.fbx", (0.1, 0.05, 0.96), 1),
        ),
        460,
    ),
    "strip_light": Item((Piece(f"{SHOP}Light_CeilingLight_11.fbx"),), 160, hung=True, glows=True),
    "wall_lamp": Item((Piece(f"{SHOP}Light_WallLight_04.fbx"),), 60, hung=True, glows=True),
}
SET_TRIS = 20000


def own_glow(path, own_emission):
    probe = import_fbx(path, "probe")
    lit = glow_faces(probe, own_emission)
    bpy.data.objects.remove(probe)
    return lit


def piece(name, spec, pack, rgb, emission, other, own_emission=None):
    obj = part(name, Part(spec.path, turn=spec.turn), pack, rgb, emission, other)
    if own_emission is not None:
        lit = own_glow(os.path.join(pack, "FBX", "Individual Assets", spec.path), own_emission)
        obj.data.attributes[LIT].data.foreach_set("value", [int(on) for on in lit])
    centre(obj)
    stand(obj)
    transform(obj, Matrix.Translation(spec.at))
    return obj


def build(name, item, pack, rgb, emission, other, own_emission):
    glow = own_emission if item.glows else None
    pieces = [piece(f"{name}_{i}", spec, pack, rgb, emission, other, glow) for i, spec in enumerate(item.pieces)]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in pieces:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    obj = pieces[0]
    obj.name = obj.data.name = name
    transform(obj, Matrix.Rotation(item.turn * math.pi / 2, 4, "Z"))
    centre(obj)
    stand(obj)
    if not item.hung:
        drop_ground_faces(obj)
    fit_budget(obj, item.cap)
    settle_uvs(obj, rgb)
    lit = [bool(value.value) for value in obj.data.attributes[LIT].data]
    obj.data.attributes.remove(obj.data.attributes[LIT])
    materials(obj, lit, rgb)
    xs, ys, zs = ([v.co[axis] for v in obj.data.vertices] for axis in range(3))
    print(f"[garage] {name}: {tris(obj)} tris, {sum(lit)} glowing, {max(xs) - min(xs):.2f} x {max(ys) - min(ys):.2f} x {max(zs):.2f} m")
    return obj


def main():
    models, pack = sys.argv[sys.argv.index("--") + 1 :][:2]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rgb = load_rgb(os.path.join(pack, ATLAS))
    emission = load_rgb(os.path.join(pack, EMISSION))
    other = load_rgb(os.path.join(pack, OTHER_ATLAS))
    own_emission = load_rgb(os.path.join(pack, OWN_EMISSION))
    roots = [build(name, item, pack, rgb, emission, other, own_emission) for name, item in ITEMS.items()]
    total = sum(tris(obj) for obj in roots)
    if total > SET_TRIS:
        sys.exit(f"garage set has {total} tris, over {SET_TRIS}")
    bake_vertex_ao(roots)
    export(roots, "garage_set.glb", texcoords=True)
    print(f"[garage] {len(roots)} items, {total} tris, in {models}")


if __name__ == "__main__":
    main()
