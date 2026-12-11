import {
  CARS,
  CHAOS_ORBS,
  CHAOS_ORB_KINDS,
  PERSONA_BODIES,
  PERSONA_ITEMS,
  PERSONA_ITEM_IDS,
  SCATTER_KINDS,
  type CarId,
  type ChaosOrbKind,
  type PersonaBody,
  type PersonaItemId,
  type PersonaSlot,
} from "@taxiworld/shared";
import { TRIM_PIECES, type TrimPiece } from "../../render/buildings/decor/streetTrims.ts";
import { CLOSURE_MODELS } from "../../render/closures.ts";
import { SPECIES, type Species } from "../../render/fauna/budget.ts";
import { GARAGE_ITEMS, type GarageFitting, type GarageItem } from "../../render/garageSet.ts";
import { LONDON_LANDMARKS, landmarkModelNames } from "../../render/landmarks.ts";
import { CAR_MODEL_FILES, CROWD_PARTS, type CrowdPart } from "../../render/models/library.ts";
import { TRAFFIC_VARIANTS, trafficFile, type TrafficVariant } from "../../render/models/traffic.ts";
import { bodyFile, pieceFile } from "../../render/persona/kit.ts";
import { PACK_PROP_MODELS } from "../../render/propAtlas.ts";
import { FAR_LOD_KINDS, farModelName } from "../../render/scatter.ts";
import { SIGNAL_LAMPS } from "../../render/signals.ts";
import { SMASHABLE_MODELS } from "../../render/smashables.ts";

export type ModelCategory =
  | "cabs"
  | "traffic"
  | "animals"
  | "landmarks"
  | "props"
  | "trims"
  | "setpieces"
  | "crowd"
  | "persona";

export const MODEL_CATEGORIES: readonly { id: ModelCategory; label: string }[] = [
  { id: "cabs", label: "Player Cabs" },
  { id: "traffic", label: "Traffic" },
  { id: "animals", label: "Animals" },
  { id: "landmarks", label: "Landmarks" },
  { id: "props", label: "Props" },
  { id: "trims", label: "Building Trims" },
  { id: "setpieces", label: "Set Pieces & Pickups" },
  { id: "crowd", label: "Crowd" },
  { id: "persona", label: "Persona Kit" },
];

const VALID_CATEGORY_IDS = new Set<string>(MODEL_CATEGORIES.map((c) => c.id));

export type PropShader = "pack" | "atlas" | "vertex";

interface BaseModelEntry {
  id: string;
  category: ModelCategory;
  label: string;
  glb: string;
  node?: string;
  pipeline: string;
  lod?: "near" | "far";
  tags: readonly string[];
}

export type ModelEntry =
  | (BaseModelEntry & { kind: "cab"; carId: CarId })
  | (BaseModelEntry & { kind: "traffic"; variant: TrafficVariant })
  | (BaseModelEntry & { kind: "animal"; species: Species })
  | (BaseModelEntry & { kind: "landmark" })
  | (BaseModelEntry & { kind: "prop"; propShader: PropShader })
  | (BaseModelEntry & { kind: "trim"; piece: TrimPiece; isShop: boolean })
  | (BaseModelEntry & { kind: "garage"; garageNode: GarageItem | GarageFitting })
  | (BaseModelEntry & { kind: "podium" })
  | (BaseModelEntry & { kind: "chaosOrb"; orbKind: ChaosOrbKind })
  | (BaseModelEntry & { kind: "speedCamera" })
  | (BaseModelEntry & { kind: "crowd"; crowdPart: CrowdPart; lod: "near" | "far" })
  | (BaseModelEntry & { kind: "personaBody"; body: PersonaBody })
  | (BaseModelEntry & {
      kind: "personaItem";
      itemId: PersonaItemId;
      body: PersonaBody;
      slot: PersonaSlot;
    });

function humanize(raw: string): string {
  return raw
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const VERTEX_PROP_MODELS = new Set<string>([
  "road_closed_sign",
  "hoarding_panel",
  "boat_tour",
  "boat_small",
  "gull",
]);

function buildCabEntries(): ModelEntry[] {
  return CAR_MODEL_FILES.map((carId) => ({
    id: `cab:${carId}`,
    category: "cabs",
    label: CARS[carId].name,
    glb: carId,
    kind: "cab",
    carId,
    pipeline: "buildCar",
    tags: ["vehicle", "cab", carId, CARS[carId].name.toLowerCase()],
  }));
}

function buildTrafficEntries(): ModelEntry[] {
  return TRAFFIC_VARIANTS.map((variant) => {
    const file = trafficFile(variant);
    return {
      id: `traffic:${variant}`,
      category: "traffic",
      label: humanize(variant),
      glb: file,
      node: variant,
      kind: "traffic",
      variant,
      pipeline: file === "traffic_pack" ? "pack_vehicles" : "vehicles_atlas",
      tags: ["vehicle", "traffic", variant, file],
    };
  });
}

function buildAnimalEntries(): ModelEntry[] {
  return SPECIES.map((species) => ({
    id: `animal:${species}`,
    category: "animals",
    label: humanize(species),
    glb: "animals",
    node: species,
    kind: "animal",
    species,
    pipeline: "pack_animals + VAT",
    tags: ["fauna", "animal", species],
  }));
}

function buildLandmarkEntries(): ModelEntry[] {
  const names = [
    ...new Set([
      ...landmarkModelNames(LONDON_LANDMARKS),
      "fountain",
      "palace_pinnacle",
      "palace_turret",
    ]),
  ];
  return names.map((name) => ({
    id: `landmark:${name}`,
    category: "landmarks",
    label: humanize(name),
    glb: name,
    kind: "landmark",
    pipeline: "LandmarkView",
    tags: ["landmark", "city", name],
  }));
}

function buildPropEntries(): ModelEntry[] {
  const scatterSet = new Set<string>(SCATTER_KINDS);
  const farSet = new Set<string>(FAR_LOD_KINDS.map(farModelName));
  const signalSet = new Set<string>(Object.values(SIGNAL_LAMPS));
  const smashableSet = new Set<string>(Object.values(SMASHABLE_MODELS).map((s) => s.model));
  const closureSet = new Set<string>(CLOSURE_MODELS);
  const waterfrontList = ["pier", "boat_sail"] as const;
  const waterfrontSet = new Set<string>(waterfrontList);
  const ambientList = ["boat_tour", "boat_small", "gull"] as const;
  const ambientSet = new Set<string>(ambientList);

  const ordered = [
    ...new Set<string>([
      ...SCATTER_KINDS,
      ...FAR_LOD_KINDS.map(farModelName),
      ...Object.values(SIGNAL_LAMPS),
      ...Object.values(SMASHABLE_MODELS).map((s) => s.model),
      ...CLOSURE_MODELS,
      ...waterfrontList,
      ...ambientList,
    ]),
  ];

  return ordered.map((name) => {
    const isFar = farSet.has(name);
    const propShader: PropShader = PACK_PROP_MODELS.has(name)
      ? "pack"
      : VERTEX_PROP_MODELS.has(name)
        ? "vertex"
        : "atlas";
    const tags: string[] = [name];
    if (scatterSet.has(name)) tags.push("scatter");
    if (smashableSet.has(name)) tags.push("smashable");
    if (closureSet.has(name)) tags.push("closure");
    if (signalSet.has(name)) tags.push("signal");
    if (waterfrontSet.has(name)) tags.push("waterfront");
    if (ambientSet.has(name)) tags.push("ambient");
    if (isFar) tags.push("far-lod");

    const pipeline =
      propShader === "pack"
        ? "StreetLife (pack_props)"
        : propShader === "vertex"
          ? "Vertex Color (closure/ambient)"
          : "StreetLife (props_atlas)";

    return {
      id: `prop:${name}`,
      category: "props",
      label: isFar ? `${humanize(name.slice(0, -4))} (Far LOD)` : humanize(name),
      glb: name,
      kind: "prop",
      propShader,
      lod: isFar ? "far" : "near",
      pipeline,
      tags,
    };
  });
}

function buildTrimEntries(): ModelEntry[] {
  return TRIM_PIECES.map((piece) => {
    const isShop = piece.startsWith("trim_shop_");
    return {
      id: `trim:${piece}`,
      category: "trims",
      label: humanize(piece.replace(/^trim_/, "")),
      glb: piece,
      kind: "trim",
      piece,
      isShop,
      pipeline: isShop ? "StreetTrimView (shop neon)" : "StreetTrimView",
      tags: ["trim", "building", piece, ...(isShop ? ["shop", "neon"] : [])],
    };
  });
}

const PODIUM_NODES = [
  "podium_deck",
  "podium_stanchion_run",
  "podium_truss_left",
  "podium_truss_right",
  "podium_car_pad",
  "podium_plinth_1",
  "podium_plinth_2",
  "podium_plinth_3",
  "podium_crown",
] as const;

const SPEED_CAMERA_NODES = ["speed_camera_wall", "speed_camera_parapet"] as const;

function buildSetPieceEntries(): ModelEntry[] {
  const garageNodes: readonly (GarageItem | GarageFitting)[] = [
    ...(Object.keys(GARAGE_ITEMS) as GarageItem[]),
    "strip_light",
    "wall_lamp",
  ];
  const garageEntries: ModelEntry[] = garageNodes.map((node) => ({
    id: `garage:${node}`,
    category: "setpieces",
    label: `Garage: ${humanize(node)}`,
    glb: "garage_set",
    node,
    kind: "garage",
    garageNode: node,
    pipeline: "ShowroomRoom (pack_props)",
    tags: ["garage", "showroom", "garage_set", node],
  }));

  const podiumEntries: ModelEntry[] = PODIUM_NODES.map((node) => ({
    id: `podium:${node}`,
    category: "setpieces",
    label: `Podium: ${humanize(node.replace(/^podium_/, ""))}`,
    glb: "podium_set",
    node,
    kind: "podium",
    pipeline: "PodiumStage",
    tags: ["podium", "westminster", "podium_set", node],
  }));

  const orbEntries: ModelEntry[] = CHAOS_ORB_KINDS.map((orbKind) => ({
    id: `orb:${orbKind}`,
    category: "setpieces",
    label: `${CHAOS_ORBS[orbKind].name} Orb`,
    glb: "chaos_orbs",
    node: `orb_${orbKind}`,
    kind: "chaosOrb",
    orbKind,
    pipeline: "ChaosOrbBeacon",
    tags: ["chaos", "orb", "pickup", "chaos_orbs", orbKind, CHAOS_ORBS[orbKind].name.toLowerCase()],
  }));

  const speedCamEntries: ModelEntry[] = SPEED_CAMERA_NODES.map((node) => ({
    id: `speedcam:${node}`,
    category: "setpieces",
    label: humanize(node),
    glb: "speed_camera",
    node,
    kind: "speedCamera",
    pipeline: "SpeedCameraView",
    tags: ["speed", "camera", "gatso", "speed_camera", node],
  }));

  return [...garageEntries, ...podiumEntries, ...orbEntries, ...speedCamEntries];
}

function buildCrowdEntries(): ModelEntry[] {
  const entries: ModelEntry[] = [];
  for (const part of CROWD_PARTS) {
    const nice = humanize(part.replace(/^ped_/, ""));
    entries.push({
      id: `crowd:${part}`,
      category: "crowd",
      label: nice,
      glb: part,
      kind: "crowd",
      crowdPart: part,
      lod: "near",
      pipeline: "crowdMaterial + crowd_anims",
      tags: ["crowd", "pedestrian", part, "near-lod"],
    });
    const farFile = `${part}_far`;
    entries.push({
      id: `crowd:${farFile}`,
      category: "crowd",
      label: `${nice} (Far LOD)`,
      glb: farFile,
      kind: "crowd",
      crowdPart: part,
      lod: "far",
      pipeline: "crowdMaterial + crowd_anims",
      tags: ["crowd", "pedestrian", part, farFile, "far-lod"],
    });
  }
  return entries;
}

function buildPersonaEntries(): ModelEntry[] {
  const bodies: ModelEntry[] = PERSONA_BODIES.map((body) => {
    const file = bodyFile(body);
    return {
      id: `persona:${file}`,
      category: "persona",
      label: `Base Body (${body === "male" ? "Male" : "Female"})`,
      glb: file,
      kind: "personaBody",
      body,
      pipeline: "PersonaKit (pack_characters)",
      tags: ["persona", "body", body, file],
    };
  });

  const items: ModelEntry[] = [];
  for (const itemId of PERSONA_ITEM_IDS) {
    const spec = PERSONA_ITEMS[itemId];
    const bodiesForItem: readonly PersonaBody[] = spec.slot === "beard" ? ["male"] : PERSONA_BODIES;
    for (const body of bodiesForItem) {
      const file = pieceFile(itemId, body);
      const suffix = body === "male" ? "M" : "F";
      items.push({
        id: `persona:${file}`,
        category: "persona",
        label: `${spec.name} (${suffix})`,
        glb: file,
        kind: "personaItem",
        itemId,
        body,
        slot: spec.slot,
        pipeline: "PersonaKit (pack_characters)",
        tags: ["persona", spec.slot, body, itemId, file, spec.name.toLowerCase()],
      });
    }
  }
  return [...bodies, ...items];
}

export const MODEL_CATALOG: readonly ModelEntry[] = [
  ...buildCabEntries(),
  ...buildTrafficEntries(),
  ...buildAnimalEntries(),
  ...buildLandmarkEntries(),
  ...buildPropEntries(),
  ...buildTrimEntries(),
  ...buildSetPieceEntries(),
  ...buildCrowdEntries(),
  ...buildPersonaEntries(),
];

export const CATALOG_BY_ID: ReadonlyMap<string, ModelEntry> = new Map(
  MODEL_CATALOG.map((entry) => [entry.id, entry]),
);

export const USED_GLB_FILES: ReadonlySet<string> = new Set(MODEL_CATALOG.map((entry) => entry.glb));

export interface CatalogFilter {
  query: string;
  category: ModelCategory | "all";
  showFarLod: boolean;
}

export function filterCatalog(
  entries: readonly ModelEntry[],
  { query, category, showFarLod }: CatalogFilter,
): ModelEntry[] {
  const needle = query.trim().toLowerCase();
  const terms = needle ? needle.split(/\s+/) : [];
  return entries.filter((entry) => {
    if (!showFarLod && entry.lod === "far") return false;
    if (category !== "all" && entry.category !== category) return false;
    if (terms.length === 0) return true;
    const haystack = [
      entry.id,
      entry.label,
      entry.glb,
      entry.node ?? "",
      entry.pipeline,
      ...entry.tags,
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export interface ViewerParams {
  modelId?: string;
  category: ModelCategory | "all";
  raw: boolean;
  showFarLod: boolean;
}

export function parseViewerParams(search: string): ViewerParams {
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const rawModel = query.get("model") ?? undefined;
  const modelId = rawModel && CATALOG_BY_ID.has(rawModel) ? rawModel : undefined;
  const rawCategory = query.get("category");
  const category: ModelCategory | "all" =
    rawCategory && VALID_CATEGORY_IDS.has(rawCategory) ? (rawCategory as ModelCategory) : "all";
  const raw = query.get("raw") === "1";
  const farParam = query.get("far");
  const showFarLod =
    farParam === "1" ||
    (farParam !== "0" && modelId !== undefined && CATALOG_BY_ID.get(modelId)?.lod === "far");
  return {
    ...(modelId !== undefined && { modelId }),
    category,
    raw,
    showFarLod,
  };
}

export function buildViewerSearch(state: {
  modelId: string;
  category: ModelCategory | "all";
  raw: boolean;
  showFarLod: boolean;
}): string {
  const params = new URLSearchParams();
  params.set("model", state.modelId);
  if (state.category !== "all") params.set("category", state.category);
  if (state.raw) params.set("raw", "1");
  if (state.showFarLod) params.set("far", "1");
  return `?${params.toString()}`;
}
