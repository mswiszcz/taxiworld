"""Declarative vehicle build specs, material slots, and measured hard-surface parts.json loader."""

import json
from dataclasses import dataclass

BODY_TRIS_TARGET = 3850
CHROME_MIN = 180
CHROME_MAX_DELTA = 32
DARK_TRIM_MAX = 96

REQUIRED_PART_FIELDS = ("name", "start_cm", "end_cm", "width_cm", "height_cm", "attach_to", "material")


@dataclass(frozen=True)
class CabSpec:
    stem: str
    paint: str
    scale: tuple[float, float, float]
    sign_color: str = "#FFD23F"
    door_prefix: str = "_Door_RL"
    electric: bool = False
    open_top: bool = False
    disc_rims: bool = False
    has_stock_spoiler: bool = False
    trike: bool = False
    strip_fbx_sign: bool = False
    stretch: float = 0.0
    stretch_cut_x: float = -0.18
    stretch_tilt_z: float = 0.0
    extra: str | None = None
    procedural: bool = False
    body_tris: int = BODY_TRIS_TARGET
    band_z: float = 0.92


@dataclass(frozen=True)
class PartSpec:
    name: str
    start_cm: float
    end_cm: float
    width_cm: float
    height_cm: float
    attach_to: str | None
    material: str
    z_cm: float = 0.0
    bevel_cm: float = 0.0


def load_parts_spec(path: str) -> list[PartSpec]:
    """Load and validate a measured parts.json spec before running any hard-surface geometry."""
    with open(path, encoding="utf8") as f:
        raw = json.load(f)
    if not isinstance(raw, list) or not raw:
        raise ValueError(f"{path}: parts.json must contain a non-empty list of part definitions")

    specs: list[PartSpec] = []
    names: set[str] = set()
    for i, entry in enumerate(raw):
        if not isinstance(entry, dict):
            raise ValueError(f"{path}[{i}]: expected object")
        missing = [k for k in REQUIRED_PART_FIELDS if k not in entry]
        if missing:
            raise ValueError(f"{path}[{i}]: missing required fields {missing}")
        name = str(entry["name"]).strip()
        if not name or name in names:
            raise ValueError(f"{path}[{i}]: duplicate or empty part name {name!r}")
        names.add(name)
        start_cm = float(entry["start_cm"])
        end_cm = float(entry["end_cm"])
        width_cm = float(entry["width_cm"])
        height_cm = float(entry["height_cm"])
        if end_cm <= start_cm or width_cm <= 0 or height_cm <= 0:
            raise ValueError(f"{path}[{i}] ({name}): dimensions must be positive (end_cm > start_cm)")
        attach_to = entry["attach_to"]
        if attach_to is not None and attach_to not in names and attach_to != "root":
            raise ValueError(f"{path}[{i}] ({name}): attach_to {attach_to!r} must precede or equal 'root'")
        specs.append(
            PartSpec(
                name=name,
                start_cm=start_cm,
                end_cm=end_cm,
                width_cm=width_cm,
                height_cm=height_cm,
                attach_to=attach_to,
                material=str(entry["material"]),
                z_cm=float(entry.get("z_cm", 0.0)),
                bevel_cm=float(entry.get("bevel_cm", 0.0)),
            )
        )
    return specs


CAB_SPECS: dict[str, CabSpec] = {
    "cabbie": CabSpec(
        stem="SM_Vehicle_Land_Sedan_02",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_RL",
        has_stock_spoiler=False,
        procedural=True,
        body_tris=3680,
        band_z=0.76,
    ),
    "roadster": CabSpec(
        stem="SM_Vehicle_Land_Muscle_01",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_L",
        has_stock_spoiler=True,
        procedural=True,
        body_tris=3680,
        band_z=0.67,
    ),
    "cruiser": CabSpec(
        stem="SM_Vehicle_Land_Sedan_02",
        paint="#FFC42E",
        scale=(0.96, 1.02, 1.08),
        door_prefix="_Door_RL",
        has_stock_spoiler=True,
        strip_fbx_sign=False,
        extra="promo_cruiser",
        procedural=True,
        body_tris=2950,
        band_z=0.74,
    ),
    "hatch": CabSpec(
        stem="SM_Vehicle_Land_SUV",
        paint="#FFC42E",
        scale=(1.02, 1.08, 0.96),
        door_prefix="_Door_RL",
        has_stock_spoiler=True,
        extra="hatch_interior",
        procedural=True,
        body_tris=3050,
        band_z=0.71,
    ),
    "float": CabSpec(
        stem="SM_Vehicle_Land_Farm_Truck",
        paint="#FFC42E",
        scale=(0.94, 0.94, 0.94),
        door_prefix="_Door_L",
        electric=True,
        stretch=0.82,
        stretch_cut_x=-0.310,
        stretch_tilt_z=0.08,
        extra="float_crewcab",
        procedural=True,
        body_tris=3200,
        band_z=0.77,
    ),
    "cart": CabSpec(
        stem="SM_Vehicle_Land_Airport_PassengerCar",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="",
        electric=True,
        trike=False,
        extra="cart_canopy",
        procedural=True,
        body_tris=2600,
        band_z=0.62,
    ),
    "tuktuk": CabSpec(
        stem="",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="",
        trike=True,
        procedural=True,
        body_tris=3200,
        band_z=0.74,
    ),
    "icecream": CabSpec(
        stem="SM_Vehicle_Land_Van",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_FL_01",
        procedural=True,
        body_tris=3500,
        band_z=0.80,
    ),
    "ecar": CabSpec(
        stem="SM_Vehicle_Land_Sedan_EV",
        paint="#FFC42E",
        scale=(1.0, 1.04, 1.01),
        door_prefix="_Door_RL",
        electric=True,
        disc_rims=False,
        extra="ecar_cladding",
        procedural=True,
        body_tris=3350,
        band_z=0.70,
    ),
    "cabrio": CabSpec(
        stem="SM_Vehicle_Land_Sports",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_L",
        open_top=True,
        has_stock_spoiler=False,
        procedural=True,
        body_tris=3680,
        band_z=0.69,
    ),
    "limo": CabSpec(
        stem="SM_Vehicle_Land_Sedan_02",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_RL",
        stretch=1.40,
        stretch_cut_x=-0.18,
        extra="limo_front",
        procedural=True,
        body_tris=3150,
        band_z=0.77,
    ),
    "pickup": CabSpec(
        stem="SM_Vehicle_Land_PickupTruck",
        paint="#FFC42E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_RL",
        extra="pickup_rollbar",
        procedural=True,
        body_tris=3360,
        band_z=0.87,
    ),
}

CAB_SLOTS = (
    "paint",
    "trim",
    "chrome",
    "glass",
    "interior",
    "light_head",
    "light_brake",
    "light_reverse",
    "light_indicator",
    "sign",
    "sign_text",
    "crate",
    "bottle",
    "wafer",
    "scoop",
    "flake",
    "canvas",
)
