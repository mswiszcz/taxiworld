"""Contact sheet of fitted kit pieces: two cells per piece on the base body, front three-quarter and back
three-quarter, and a third straight from the side for hair, hats and glasses; the camera at the piece's height, body in
neutral grey, piece in its own texture, smooth-shaded (fitted files carry no normals, as intake writes none) except
hats and glasses, which are built at their triangle budget and shown flat, faceted as they are, evenly lit, labelled with its name. Each cell frames the piece and what it sits on: head and shoulders for hair, hats and glasses, the left
hand for gloves, the lower legs for shoes, the whole figure otherwise. Pieces from `<dir>/_rejected/` (outside their
region) are labelled REJECTED in red. This sheet is what the fit is judged by.

Run: npm run art:fit:sheet -- <fitted dir> --body <body.glb> --out <sheet.png>
"""

import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from common import reset_scene  # noqa: E402

CELL = 400
COLUMNS = 6
VIEWS = (("front", Vector((1.0, -0.8, 0.12)).normalized()), ("back", Vector((-1.0, -0.8, 0.12)).normalized()))
SIDE = ("side", Vector((0.0, -1.0, 0.05)).normalized())
HEAD_KINDS = ("hair", "hat", "glasses")
BUILT_KINDS = ("hat", "glasses")
MARGIN = 1.15
GREY = (0.7, 0.7, 0.7, 1.0)
REJECTED = "_rejected"


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="fit_sheet")
    parser.add_argument("fitted", help="directory of fitted <name>.glb files (and _rejected/)")
    parser.add_argument("--body", required=True, help="the base body GLB the pieces were fitted on")
    parser.add_argument("--out", required=True, help="the sheet PNG")
    return parser.parse_args(argv)


def pieces(folder):
    found = []
    for sub, rejected in (("", False), (REJECTED, True)):
        path = os.path.join(folder, sub)
        if os.path.isdir(path):
            found += [(os.path.join(path, f), rejected) for f in os.listdir(path) if f.endswith(".glb")]
    return sorted(found, key=lambda entry: os.path.basename(entry[0]))


def imported(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [obj for obj in bpy.data.objects if obj not in before]


def grey_body(objects):
    material = bpy.data.materials.new("body_grey")
    material.diffuse_color = GREY
    kept = []
    for obj in objects:
        if obj.type != "MESH" or obj.name.split(".")[0] != "body":
            bpy.data.objects.remove(obj)
            continue
        obj.data.materials.clear()
        obj.data.materials.append(material)
        kept.append(obj)
    return kept


def world_points(objects):
    return [tuple(obj.matrix_world @ v.co) for obj in objects if obj.type == "MESH" for v in obj.data.vertices]


def framed(kind, piece, body, lm):
    """The points a cell frames: the piece and the part of the body it sits on."""
    h = lm.height
    if kind in ("hair", "hat", "glasses"):
        return piece + [p for p in body if p[2] > lm.shoulder - 0.04 * h]
    if kind == "gloves":
        glove = [p for p in piece if p[1] > lm.cy]
        lows, highs = core.bounds(glove)
        return glove + [p for p in body if all(lows[i] - 0.04 * h <= p[i] <= highs[i] + 0.04 * h for i in range(3))]
    if kind == "shoes":
        return piece + [p for p in body if p[2] < (lm.hip + lm.ankle) / 2]
    return piece + body


def label(camera, text, colour, scale):
    curve = bpy.data.curves.new("label", "FONT")
    curve.body = text
    curve.size = 0.06 * scale
    obj = bpy.data.objects.new("label", curve)
    bpy.context.scene.collection.objects.link(obj)
    material = bpy.data.materials.new("label")
    material.diffuse_color = colour
    curve.materials.append(material)
    obj.parent = camera
    obj.location = (-0.47 * scale, -0.47 * scale, -1.0)


def setup(scene):
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.studio_light = "paint.sl"
    scene.display.shading.color_type = "TEXTURE"
    scene.display.shading.background_type = "VIEWPORT"
    scene.display.shading.background_color = (1.0, 1.0, 1.0)
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = scene.render.resolution_y = CELL
    scene.render.film_transparent = False


def render_piece(path, rejected, body_path, targets):
    reset_scene()
    scene = bpy.context.scene
    setup(scene)
    body_objects = grey_body(imported(body_path))
    body = world_points(body_objects)
    lm = core.fit_landmarks(body)
    name = os.path.splitext(os.path.basename(path))[0]
    objects = imported(path)
    kind = core.kind_of(name)
    for obj in objects:
        if obj.type == "MESH" and kind not in BUILT_KINDS:
            obj.data.shade_smooth()
    piece = world_points(objects)
    points = framed(kind, piece, body, lm)
    lows, highs = core.bounds(points)
    middle = Vector([(lows[i] + highs[i]) / 2 for i in range(3)])
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    colour = (0.85, 0.05, 0.05, 1.0) if rejected else (0.05, 0.05, 0.05, 1.0)
    for (view, direction), target in zip(views(kind), targets, strict=True):
        right = Vector((0.0, 0.0, 1.0)).cross(direction).normalized()
        up = direction.cross(right)
        across = [Vector(p).dot(right) for p in points]
        tall = [Vector(p).dot(up) for p in points]
        size = MARGIN * max(max(across) - min(across), max(tall) - min(tall))
        camera.data.ortho_scale = size
        camera.location = middle + direction * 5
        camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
        for obj in [o for o in scene.objects if o.name.startswith("label")]:
            bpy.data.objects.remove(obj)
        label(camera, f"{name} {view}{'  REJECTED' if rejected else ''}", colour, size)
        scene.render.filepath = target
        bpy.ops.render.render(write_still=True)


def views(kind):
    return (*VIEWS, SIDE) if kind in HEAD_KINDS else VIEWS


def stitch(cells, out):
    rows = math.ceil(len(cells) / COLUMNS)
    sheet = np.ones((rows * CELL, COLUMNS * CELL, 4), dtype=np.float32)
    for i, cell in enumerate(cells):
        image = bpy.data.images.load(cell)
        pixels = np.array(image.pixels[:], dtype=np.float32).reshape(CELL, CELL, 4)
        row, column = divmod(i, COLUMNS)
        top = (rows - 1 - row) * CELL
        sheet[top : top + CELL, column * CELL : (column + 1) * CELL] = pixels
        bpy.data.images.remove(image)
    image = bpy.data.images.new("sheet", COLUMNS * CELL, rows * CELL, alpha=True)
    image.pixels = sheet.ravel()
    image.filepath_raw = out
    image.file_format = "PNG"
    image.save()


def main():
    args = parse()
    found = pieces(os.path.abspath(args.fitted))
    if not found:
        sys.exit(f"fit_sheet: no fitted pieces in {args.fitted}")
    out = os.path.abspath(args.out)
    cells = []
    for i, (path, rejected) in enumerate(found):
        name = os.path.splitext(os.path.basename(path))[0]
        targets = [f"{out}.cell{i}{view}.png" for view, _ in views(core.kind_of(name))]
        render_piece(path, rejected, os.path.abspath(args.body), targets)
        cells += targets
    reset_scene()
    stitch(cells, out)
    for cell in cells:
        os.remove(cell)
    print(f"fit_sheet: {len(found)} pieces, wrote {out}")


if __name__ == "__main__":
    main()
