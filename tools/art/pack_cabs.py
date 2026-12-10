"""Backwards-compatible re-export shim for Taxiworld's modularized `tools/art/cabs/` package."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from cabs.builder import _build_door, _compute_metrics, _extract_steering, build_cab  # noqa: E402, F401
from cabs.mesh_ops import (  # noqa: E402, F401
    _add_cabin_floor_seal,
    _add_taxi_sign,
    _append_bm,
    _assign_slots,
    _build_bvh_from_parts,
    _cull_body_cavities,
    _decimate_excess_trim_only,
    _decimate_interior_subset,
    _decimate_mesh_obj,
    _detect_paint_swatch,
    _ensure_closed_glass_header,
    _ensure_reverse_lamps,
    _face_seen_in_tree,
    _frustum,
    _merge_fbx_meshes,
    _stretch_limo_bmesh,
    _strip_fbx_exhausts,
    _strip_interior_twin_glass,
    _strip_roof_taxi_sign,
    _triangulate_clean,
    cab_materials,
    extrude_contour,
    shared_atlas,
)
from cabs.modifiers import (  # noqa: E402, F401
    _add_extras,
    _boxify_cruiser,
    _boxify_ecar,
    _seal_front_grille,
    _strip_hatch_cavity,
    _unify_float_side_paint,
)
from cabs.specs import (  # noqa: E402, F401
    BODY_TRIS_TARGET,
    CAB_SLOTS,
    CAB_SPECS,
    CHROME_MAX_DELTA,
    CHROME_MIN,
    DARK_TRIM_MAX,
    CabSpec,
    PartSpec,
    load_parts_spec,
)
