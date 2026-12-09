"""Export Taxiworld's signature Hackney cab (`cabbie.glb`) built from Poly Pro Universe geometry."""

import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

from car_parts import unwrap_car  # noqa: E402
from common import bake_kit_ao, clear_materials, descendants, output_dir, reset_scene  # noqa: E402
from contract import art_check, publish, staging  # noqa: E402
from pack_cabs import build_cab  # noqa: E402


def cabbie():
    return build_cab("cabbie")


def export_cabbie():
    reset_scene()
    clear_materials()
    root, m = cabbie()
    bake_kit_ao(root)
    unwrap_car(root, m)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in descendants(root):
        obj.select_set(True)
    path = os.path.abspath(os.path.join(output_dir(), "cabbie.glb"))
    scratch = staging(os.path.dirname(path))
    staged = os.path.join(scratch, "cabbie.glb")
    bpy.ops.export_scene.gltf(
        filepath=staged,
        export_format="GLB",
        use_selection=True,
        export_texcoords=True,
        export_normals=False,
        export_yup=True,
        export_apply=True,
        export_extras=False,
        export_animations=False,
        export_attributes=True,
    )
    problems = art_check(staged)
    if problems:
        shutil.rmtree(scratch, ignore_errors=True)
        sys.exit("\n".join(problems) + "\ncabbie.glb not exported")
    publish([(staged, path)], scratch)
    print(f"wrote {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    export_cabbie()
