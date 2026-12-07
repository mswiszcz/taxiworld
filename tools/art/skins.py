"""The painted skins of the kit's painted piece (`intake_core.SKINS`): the jackets that share the model `top_jacket`.

Run: blender --background --factory-startup --python tools/art/skins.py -- refs <out-dir>
     blender --background --factory-startup --python tools/art/skins.py -- bake <piece> <front.png> <back.png>
     blender --background --factory-startup --python tools/art/skins.py -- sleeves <piece>
     blender --background --factory-startup --python tools/art/skins.py -- encode

`refs` renders the plain model from straight ahead and from straight behind, framed exactly as its UVs read a row of
the skin sheet (`intake_core.skin_uv`): the pictures an image model repaints as a bomber, a blazer and so on.
`bake` writes one piece's two repainted views into its row of `tools/art/source/<sheet>.png`: greys where the cloth
takes the item's main colour, reds where it takes its second colour, and encodes the sheet for the game. `sleeves`
marks the sleeves of a piece's row as its second-colour areas, by the model's arms. `encode` only encodes: the step after editing the sheet by hand (`tools/art/skinEncode.ts`). See [[Model Delivery#Painted skins]].
"""

import argparse
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from common import reset_scene  # noqa: E402
from contract import publish, staging  # noqa: E402

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
MODEL = os.path.join(REPO, "client", "public", "models", f"{core.SKINS['model']}.glb")
SHEET = os.path.join(REPO, "tools", "art", "source", f"{core.SKINS['sheet']}.png")
ENCODER = os.path.join(REPO, "tools", "art", "skinEncode.ts")
UNBAKED = 46 / 255
REF_WIDTH = 1024
PLAIN = (0.3, 0.3, 0.3, 1.0)
VIEWS = (("front", 1), ("back", -1))
MASK_ALPHA = 0.5
BACKGROUND = 0.9
SUBJECT_TEXELS = 3
OVERSAMPLE = 3
RIM = 4
SECOND_FROM = 0.25
SECOND_FULL = 0.75
MAIN_LEAD = 24
CUFF_FROM = 0.78
ARMHOLE_OUT = 0.29
SLEEVE_EDGE_TEXELS = 1.5


def fail(message):
    print(f"skins: {message}", file=sys.stderr)
    sys.exit(1)


def parse():
    parser = argparse.ArgumentParser(prog="skins.py")
    commands = parser.add_subparsers(dest="command", required=True)
    refs = commands.add_parser("refs")
    refs.add_argument("out")
    commands.add_parser("encode")
    commands.add_parser("sleeves").add_argument("piece", choices=core.SKINS["pieces"])
    bake = commands.add_parser("bake")
    bake.add_argument("piece", choices=core.SKINS["pieces"])
    bake.add_argument("front")
    bake.add_argument("back")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])


def imported():
    if not os.path.exists(MODEL):
        fail(f"{MODEL} is missing; run intake on {core.SKINS['model']} first")
    bpy.ops.import_scene.gltf(filepath=MODEL)


def arms():
    """(armhole, elbow, cuff) per arm of the imported model's rig, for `core.sleeve_share`: the top of the armhole
    seam, `ARMHOLE_OUT` of the upper arm out along it from the shoulder joint, the elbow, and the point `CUFF_FROM` of
    the way down the forearm where the sleeve's cuff rib starts."""
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    def joint(name):
        return tuple(rig.matrix_world @ rig.data.bones[name].head_local)

    limbs = []
    for side in core.SIDES:
        shoulder, elbow, wrist = joint(f"upper_arm_{side}"), joint(f"forearm_{side}"), joint(f"hand_{side}")
        limbs.append((core.lerp(shoulder, elbow, ARMHOLE_OUT), elbow, core.lerp(elbow, wrist, CUFF_FROM)))
    return limbs


def load_model():
    """The shipped painted model in its rest pose, as one plain mesh in world coordinates."""
    imported()
    source = next(o for o in bpy.data.objects if o.type == "MESH" and o.modifiers)
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(graph))
    mesh.transform(source.matrix_world)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    model = bpy.data.objects.new("model", mesh)
    bpy.context.scene.collection.objects.link(model)
    material = bpy.data.materials.new("plain")
    material.use_backface_culling = True
    material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = PLAIN
    material.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    mesh.materials.clear()
    mesh.materials.append(material)
    return model


def frame(model):
    """(centre, width, height) of the view a half row of the sheet shows: the model's bounds side to side and in
    height, grown by the padding `core.skin_uv` leaves round them."""
    lows, highs = core.bounds([tuple(v.co) for v in model.data.vertices])
    cell = (core.SKIN_SIZE[0] / 2, core.SKIN_SIZE[1] / core.SKINS["rows"])
    width = (highs[1] - lows[1]) / (1 - 2 * core.SKIN_PAD / cell[0])
    height = (highs[2] - lows[2]) / (1 - 2 * core.SKIN_PAD / cell[1])
    return Vector(core.lerp(lows, highs, 0.5)), width, height


def studio(transparent):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.world = bpy.data.worlds.new("world")
    background = scene.world.node_tree.nodes["Background"]
    background.inputs[0].default_value = (1, 1, 1, 1)
    background.inputs[1].default_value = 1.0
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    scene.collection.objects.link(camera)
    scene.camera = camera
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 1.5
    scene.collection.objects.link(sun)
    return scene, camera, sun


def shoot(scene, camera, sun, view, side, path):
    centre, width, height = view
    ahead = Vector((side, 0.0, 0.0))
    camera.location = centre + ahead * 5
    camera.rotation_euler = ahead.to_track_quat("Z", "Y").to_euler()
    sun.rotation_euler = (ahead + Vector((0.0, -0.3 * side, 0.6))).normalized().to_track_quat("Z", "Y").to_euler()
    camera.data.ortho_scale = max(width, height)
    scene.render.resolution_x = REF_WIDTH
    scene.render.resolution_y = round(REF_WIDTH * height / width)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def refs(out):
    os.makedirs(out, exist_ok=True)
    model = load_model()
    scene, camera, sun = studio(transparent=False)
    for name, side in VIEWS:
        shoot(scene, camera, sun, frame(model), side, os.path.join(out, f"{name}.png"))
    print(f"skins: wrote {out}/front.png and back.png, {scene.render.resolution_x} x {scene.render.resolution_y}")


def pixels(path):
    """The picture at `path`, rows from the top, values as stored."""
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = "Non-Color"
    width, height = image.size
    data = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(height, width, 4)[::-1]


def resized(grid, size):
    """`grid` (rows, columns) resampled to `size` (width, height): bilinear at `OVERSAMPLE` times the size, then
    averaged down, so a picture three times too large is not aliased."""
    width, height = size[0] * OVERSAMPLE, size[1] * OVERSAMPLE
    rows = np.clip((np.arange(height) + 0.5) * grid.shape[0] / height - 0.5, 0, grid.shape[0] - 1)
    columns = np.clip((np.arange(width) + 0.5) * grid.shape[1] / width - 0.5, 0, grid.shape[1] - 1)
    top, left = np.floor(rows).astype(int), np.floor(columns).astype(int)
    below, right = np.minimum(top + 1, grid.shape[0] - 1), np.minimum(left + 1, grid.shape[1] - 1)
    down, across = (rows - top)[:, None], (columns - left)[None, :]
    fine = (
        grid[top][:, left] * (1 - down) * (1 - across)
        + grid[top][:, right] * (1 - down) * across
        + grid[below][:, left] * down * (1 - across)
        + grid[below][:, right] * down * across
    )
    return fine.reshape(size[1], OVERSAMPLE, size[0], OVERSAMPLE).mean(axis=(1, 3))


def span(present):
    """(first, one past last) index where `present` holds."""
    found = np.flatnonzero(present)
    return int(found[0]), int(found[-1]) + 1


def bounds_of(subject):
    """(top, bottom, left, right) of a mask, ignoring rows and columns with fewer than `SUBJECT_TEXELS` of it."""
    return (*span(subject.sum(axis=1) >= SUBJECT_TEXELS), *span(subject.sum(axis=0) >= SUBJECT_TEXELS))


def second_share(painted):
    """How much of each texel of a painted view is the second colour: 0 for a grey, 1 for a pure red, by how far
    green and blue fall below red. Below `SECOND_FROM` it counts as none and above `SECOND_FULL` as all, so the faint
    tints of an image model's greys mark nothing."""
    red = np.maximum(painted[..., 0], 1e-3)
    share = 1 - np.maximum(painted[..., 1], painted[..., 2]) / red
    return np.clip((share - SECOND_FROM) / (SECOND_FULL - SECOND_FROM), 0.0, 1.0)


def seated(painted, inside):
    """The painted view laid over the model as (shade, share of the second colour, subject): the picture's subject
    (everything but its white background) is cut out by its bounds and resized onto the bounds of the mask `inside`,
    so a repaint that an image model shifted or rescaled a little still lands on the model. The shade is the
    brightest channel, so a red reads as bright as the grey it stands for."""
    shade = painted[..., :3].max(axis=2)
    subject = painted[..., :3].min(axis=2) < BACKGROUND
    top, bottom, left, right = bounds_of(subject)
    to_top, to_bottom, to_left, to_right = bounds_of(inside)
    size = (to_right - to_left, to_bottom - to_top)

    def laid(layer, blank):
        cell = np.full(inside.shape, blank, dtype=np.float32)
        cell[to_top:to_bottom, to_left:to_right] = resized(layer[top:bottom, left:right], size)
        return cell

    return laid(shade, 1.0), laid(second_share(painted), 0.0), laid(subject.astype(np.float32), 0.0) > 0.5


def shrunk(inside, texels=RIM):
    """The mask without its outer `texels` rings: the painting's outline there is blended with its white background,
    and faces edge-on to the view sample exactly that rim."""
    for _ in range(texels):
        kept = inside.copy()
        for axis, shift in ((0, 1), (0, -1), (1, 1), (1, -1)):
            kept &= np.roll(inside, shift, axis)
        inside = kept
    return inside


def flooded(grey, painted):
    """`grey` with every texel outside the mask `painted` given the mean of its filled neighbours, ring by ring out
    from the painting, so the picture's background never bleeds onto the model's edge, and what lies just past the
    painted cloth (a flank edge-on to the view, a hem that hangs lower on the other body) continues the cloth and the
    band next to it."""
    grey, filled = grey.copy(), painted.copy()
    while filled.any() and not filled.all():
        total = np.zeros_like(grey)
        count = np.zeros_like(grey)
        for axis, shift in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(filled, shift, axis)
            edge = [slice(None), slice(None)]
            edge[axis] = 0 if shift == 1 else -1
            near[tuple(edge)] = False
            total += np.where(near, np.roll(grey, shift, axis), 0.0)
            count += near
        grow = ~filled & (count > 0)
        grey[grow] = total[grow] / count[grow]
        filled |= grow
    return grey if filled.all() else np.full_like(grey, core.ZONE_NEUTRAL)


def main_led(second, painted, texels=MAIN_LEAD):
    """(share, mask) for flooding the second colour's share: the main colour first grows `texels` past the painted
    cloth on its own. Between a trunk in the main colour and a sleeve in the second, the flank of the wider body
    reads well into the gap, and it belongs to the trunk."""
    main = painted & (second < 0.5)
    for _ in range(texels):
        grown = main.copy()
        for axis, shift in ((0, 1), (0, -1), (1, 1), (1, -1)):
            grown |= np.roll(main, shift, axis)
        main = grown & (~painted | main)
    return np.where(main & ~painted, 0.0, second), painted | main


def neutral(grey, inside):
    """A view's luminance as the tint's multiplier: scaled so the median over the model is `core.ZONE_NEUTRAL`,
    like a baked piece's tinted zone."""
    return np.clip(grey * (core.ZONE_NEUTRAL / max(float(np.median(grey[inside])), 1e-3)), 0.0, 1.0)


def row_span(piece):
    """(top, bottom) texel rows of the piece's row in the sheet."""
    height = core.SKIN_SIZE[1] / core.SKINS["rows"]
    row = core.SKINS["pieces"].index(piece)
    return round(row * height), round((row + 1) * height)


def marked(shade, second):
    """A view as the sheet stores it, easy to read and to repaint by hand: a grey where the cloth takes the item's
    main colour, a red where it takes the second colour, the red channel the shade of both."""
    other = shade * (1 - second)
    return np.stack([shade, other, other], axis=2)


def load_sheet():
    width, height = core.SKIN_SIZE
    if not os.path.exists(SHEET):
        return np.full((height, width, 3), UNBAKED, dtype=np.float32)
    return pixels(SHEET)[..., :3].copy()


def save_sheet(sheet, path):
    height, width = sheet.shape[:2]
    image = bpy.data.images.new("sheet", width, height, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.ones((height, width, 4), dtype=np.float32)
    rgba[..., :3] = sheet[::-1]
    image.pixels.foreach_set(rgba.reshape(-1))
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


def bake(piece, front, back):
    model = load_model()
    scene, camera, sun = studio(transparent=True)
    scratch = staging(os.path.dirname(SHEET))
    top, bottom = row_span(piece)
    half = core.SKIN_SIZE[0] // 2
    sheet = load_sheet()
    for column, ((name, side), path) in enumerate(zip(VIEWS, (front, back), strict=True)):
        mask_path = os.path.join(scratch, f"mask-{name}.png")
        shoot(scene, camera, sun, frame(model), side, mask_path)
        inside = resized(pixels(mask_path)[..., 3], (half, bottom - top)) > MASK_ALPHA
        shade, second, subject = seated(pixels(path), inside)
        painted = shrunk(inside & subject)
        sheet[top:bottom, column * half : (column + 1) * half] = marked(
            flooded(neutral(shade, painted), painted), flooded(*main_led(second, painted))
        )
        os.remove(mask_path)
    staged = os.path.join(scratch, os.path.basename(SHEET))
    save_sheet(sheet, staged)
    publish([(staged, SHEET)], scratch)
    encode()
    print(f"skins: baked {piece} into rows {top}..{bottom} of {os.path.relpath(SHEET, REPO)}")


def sleeves(piece):
    """Marks the sleeves in the piece's row as second colour and everything else as main, keeping every shade: the
    armhole and the cuff's edge are the straight lines of `core.sleeve_share`, the same in both views and in the
    texels past the model's outline that the other body reads."""
    imported()
    limbs = arms()
    model = load_model()
    lows, highs = core.bounds([tuple(v.co) for v in model.data.vertices])
    top, bottom = row_span(piece)
    width = core.SKIN_SIZE[0]
    sheet = load_sheet()
    soft = SLEEVE_EDGE_TEXELS * (highs[2] - lows[2]) / (bottom - top)
    share = np.array(
        [
            [
                core.sleeve_share(core.skin_point((x + 0.5) / width, 1 - (y + 0.5) / (bottom - top), lows, highs)[1], limbs, soft)
                for x in range(width)
            ]
            for y in range(bottom - top)
        ],
        dtype=np.float32,
    )
    sheet[top:bottom] = marked(sheet[top:bottom, :, 0], share)
    scratch = staging(os.path.dirname(SHEET))
    staged = os.path.join(scratch, os.path.basename(SHEET))
    save_sheet(sheet, staged)
    publish([(staged, SHEET)], scratch)
    encode()
    print(f"skins: marked the sleeves of {piece} in rows {top}..{bottom} of {os.path.relpath(SHEET, REPO)}")


def encode():
    """The sheet as it lies on disk, hand-edited or baked, encoded into the textures the game loads."""
    subprocess.run(["node", ENCODER], check=True)


def main():
    args = parse()
    reset_scene()
    if args.command == "refs":
        refs(os.path.abspath(args.out))
    elif args.command == "encode":
        encode()
    elif args.command == "sleeves":
        sleeves(args.piece)
    else:
        bake(args.piece, os.path.abspath(args.front), os.path.abspath(args.back))


main()
