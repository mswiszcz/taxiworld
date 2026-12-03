"""Render one root of a GLB as four orthographic views laid out like a Tripo reference board.

Usage: Blender --background --factory-startup --python tools/art/board_render.py -- MODEL.glb ROOT OUT_DIR
Writes ROOT-front/right/back/left.png; join them with `magick montage ... -tile 2x2 -geometry +0+0`.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

VIEWS = {"front": (1, 0), "right": (0, -1), "back": (-1, 0), "left": (0, 1)}


def main():
    glb, root, out = sys.argv[sys.argv.index("--") + 1 :]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.79, 0.79, 0.79, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4.0
    sun.rotation_euler = (math.radians(35), math.radians(15), math.radians(30))
    scene.collection.objects.link(sun)
    bpy.ops.import_scene.gltf(filepath=glb)
    tops = [o for o in bpy.context.selected_objects if o.parent is None]
    shown = next(o for o in tops if o.name == root)
    objects = [shown, *shown.children_recursive]
    for top in tops:
        for obj in [top, *top.children_recursive]:
            obj.hide_render = obj not in objects
    corners = [o.matrix_world @ Vector(c) for o in objects if o.type == "MESH" for c in o.bound_box]
    low = Vector(min(c[i] for c in corners) for i in range(3))
    high = Vector(max(c[i] for c in corners) for i in range(3))
    centre = (low + high) / 2
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    across, tall = max(high.x - low.x, high.y - low.y), high.z - low.z
    aspect = min(max(tall / across, 0.5), 2.0)
    scene.render.resolution_x = 768 if aspect <= 1 else round(768 / aspect)
    scene.render.resolution_y = round(scene.render.resolution_x * aspect)
    camera.data.ortho_scale = max(across, tall) * 1.2
    scene.collection.objects.link(camera)
    scene.camera = camera
    for view, (dx, dy) in VIEWS.items():
        camera.location = centre + Vector((dx, dy, 0)) * 20
        camera.rotation_euler = (centre - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(out, f"{root}-{view}.png")
        bpy.ops.render.render(write_still=True)


main()
