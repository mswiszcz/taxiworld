"""Modular Taxiworld player-cab builders, specs, and hard-surface geometry helpers."""

from cabs.specs import (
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

__all__ = [
    "BODY_TRIS_TARGET",
    "CAB_SLOTS",
    "CAB_SPECS",
    "CHROME_MAX_DELTA",
    "CHROME_MIN",
    "DARK_TRIM_MAX",
    "CabSpec",
    "PartSpec",
    "load_parts_spec",
    "shared_atlas",
    "_detect_paint_swatch",
    "build_cab",
    "extrude_contour",
]


def __getattr__(name: str):
    if name in ("shared_atlas", "_detect_paint_swatch", "extrude_contour"):
        from cabs import mesh_ops

        return getattr(mesh_ops, name)
    if name == "build_cab":
        from cabs import builder

        return builder.build_cab
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
