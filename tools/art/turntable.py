import math
import os
import sys

import bpy
from mathutils import Vector

VIEWS = {"front": 35, "side": 90, "rear": 215, "top": 145}


def arguments():
    args = sys.argv[sys.argv.index("--") + 1 :]
    return args[0], args[1], args[2:]


def stage():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 600
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.78, 1.0, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(35))
    scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=60)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens = 50
    scene.collection.objects.link(camera)
    scene.camera = camera
    return camera


def bounds(objects):
    corners = [o.matrix_world @ Vector(c) for o in objects if o.type == "MESH" for c in o.bound_box]
    low = Vector(min(c[i] for c in corners) for i in range(3))
    high = Vector(max(c[i] for c in corners) for i in range(3))
    return low, high


def aim(camera, target, azimuth, distance, height):
    angle = math.radians(azimuth)
    camera.location = target + Vector((math.cos(angle) * distance, math.sin(angle) * distance, height))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()


def render(models, out, name, root):
    camera = stage()
    bpy.ops.import_scene.gltf(filepath=os.path.join(models, f"{name}.glb"))
    tops = [o for o in bpy.context.selected_objects if o.parent is None]
    shown = next((o for o in tops if o.name == root), tops[0])
    for top in tops:
        for obj in [top] + list(top.children_recursive):
            obj.hide_render = top is not shown
    low, high = bounds([shown] + list(shown.children_recursive))
    centre = (low + high) / 2
    size = (high - low).length
    for view, azimuth in VIEWS.items():
        lift = size * (0.9 if view == "top" else 0.3)
        aim(camera, centre, azimuth, size * 1.7, lift)
        label = f"{name}-{root}" if root else name
        bpy.context.scene.render.filepath = os.path.join(out, f"turntable-{label}-{view}.png")
        bpy.ops.render.render(write_still=True)


def main():
    models, out, names = arguments()
    for entry in names:
        name, _, root = entry.partition(":")
        render(models, out, name, root)


main()
