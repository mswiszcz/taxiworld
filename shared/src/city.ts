export type Vec2 = [number, number];

export type RoadKind = "major" | "minor" | "service" | "pedestrian";
export type AreaKind = "park" | "water" | "plaza";
export type EndCapKind = "open" | "culdesac" | "square";
export type BuildingRole = "church" | "civic";
export const COIN_SITE_KINDS = ["major", "minor", "ramp", "bridge"] as const;
export type CoinSiteKind = (typeof COIN_SITE_KINDS)[number];
export const CITY_EVENT_KINDS = ["roadworks", "protest", "collapse"] as const;
export type CityEventKind = (typeof CITY_EVENT_KINDS)[number];

export const SCATTER_KINDS = [
  "tree_round",
  "tree_tall",
  "tree_small",
  "tree_autumn",
  "bush",
  "hedge",
  "flower_planter",
  "lamp_post",
  "phone_box",
  "post_box",
  "bench",
  "bus_stop",
  "planter",
  "traffic_light",
  "guard_rail",
  "street_sign",
  "banner_pole",
  "bike_rack",
  "cafe_set",
  "parasol",
  "a_board",
  "crate_stack",
  "barrel",
  "flower_cart",
  "rock",
  "rock_flat",
  "grass_tuft",
  "grass_clump",
  "flowers_yellow",
  "flowers_white",
  "fern",
  "reeds",
  "play_slide",
  "play_swing",
  "play_seesaw",
  "scaffold",
] as const;
export type ScatterKind = (typeof SCATTER_KINDS)[number];

export const MIN_ROAD_WIDTH: Record<RoadKind, number> = {
  major: 6,
  minor: 5,
  service: 3.5,
  pedestrian: 2.5,
};

export interface Road {
  kind: RoadKind;
  width: number;
  bridge: boolean;
  parapets?: false;
  cantilever?: "start" | "end";
  cantileverHeight?: number;
  oneway?: true;
  deadEnd?: true;
  lanesForward?: number;
  lanesBackward?: number;
  level?: number;
  crossings?: number[];
  endCaps?: readonly [EndCapKind, EndCapKind];
  name?: string;
  editorId?: string;
  points: Vec2[];
}

export interface Building {
  height: number;
  base: number;
  footprint: Vec2[];
  party?: number[];
  landmark?: string;
  role?: BuildingRole;
}

export interface BusStop {
  position: Vec2;
  heading: number;
  shelter: boolean;
  name?: string;
}

export interface Area {
  kind: AreaKind;
  polygon: Vec2[];
}

export interface Landmark {
  id: string;
  name: string;
  position: Vec2;
}

export interface Terrain {
  cellSize: number;
  cols: number;
  rows: number;
  minX: number;
  minY: number;
  waterLevel: number;
  heights: string;
}

export type RampStyle = "park" | "plaza" | "bump";

export interface RampProp {
  kind: "ramp";
  style?: RampStyle;
  position: Vec2;
  heading: number;
  length: number;
  width: number;
  height: number;
  editorId?: string;
}

export type SmashableKind =
  "stall" | "bin" | "bollard" | "cone" | "barrier" | "bump_sign" | "road_end_sign";

export interface SmashableProp {
  kind: SmashableKind;
  position: Vec2;
  heading: number;
  editorId?: string;
}

export interface BlockadeProp {
  kind: "blockade";
  position: Vec2;
  heading: number;
  width: number;
  /** True when placed inside the city bounds on a dead-end mouth (not on the outer perimeter). */
  interior?: true;
  editorId?: string;
}

export type Prop = RampProp | SmashableProp | BlockadeProp;

export type AdSlotKind = "billboard" | "post" | "wall";

export interface AdSlot {
  id: number;
  kind: AdSlotKind;
  position: Vec2;
  heading: number;
}

export interface ShortcutGate {
  left: Vec2;
  right: Vec2;
}

export interface Shortcut {
  id: string;
  name: string;
  path: Vec2[];
  gates: ShortcutGate[];
  maxSeconds: number;
  noSmash?: true;
  oneWay?: true;
  jump?: true;
}

export type SpawnMergeMode = "merge" | "manual";

export interface CityPodiumConfig {
  position: Vec2;
  heading?: number;
  lookAt?: Vec2;
  keepouts?: { position: Vec2; radius: number }[];
}

export interface StreetPropPlacement {
  editorId: string;
  kind: ScatterKind;
  position: Vec2;
  heading: number;
}

export interface PropExclusionZone {
  editorId: string;
  position: Vec2;
  radius: number;
  kinds?: ScatterKind[];
}

export interface CityStreetPropOverrides {
  add?: StreetPropPlacement[];
  exclude?: PropExclusionZone[];
}

export interface ChaosOrbSpawn {
  editorId: string;
  name: string;
  position: Vec2;
  height?: number;
  claimRadius?: number;
  airborne?: boolean;
}

export interface ManualCoinSite {
  editorId: string;
  kind: CoinSiteKind;
  shape: "trail" | "ring";
  position: Vec2;
  heading: number;
  count?: number;
  spacing?: number;
  radius?: number;
  lift?: number;
}

export interface SpawnExclusion {
  position: Vec2;
  radius: number;
}

export interface CityCoinSpawnConfig {
  mode: SpawnMergeMode;
  manual: ManualCoinSite[];
  exclude?: SpawnExclusion[];
}

export interface ManualPointSpawn {
  editorId: string;
  position: Vec2;
  label?: string;
}

export interface CityPointSpawnConfig {
  mode: SpawnMergeMode;
  manual: ManualPointSpawn[];
  exclude?: SpawnExclusion[];
}

export interface ManualEventSpawn {
  editorId: string;
  kind: CityEventKind;
  position: Vec2;
  heading: number;
  length: number;
  roadWidth: number;
  street?: string;
}

export interface CityEventSpawnConfig {
  mode: SpawnMergeMode;
  manual: ManualEventSpawn[];
  exclude?: SpawnExclusion[];
}

export interface CityData {
  id: string;
  name: string;
  attribution: string;
  origin: { lat: number; lon: number };
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  sourceBounds?: CityData["bounds"];
  roads: Road[];
  buildings: Building[];
  areas: Area[];
  landmarks: Landmark[];
  spawnPoints: Vec2[];
  terrain: Terrain;
  props: Prop[];
  perimeter: Vec2[][];
  closureRibbons?: Vec2[][];
  adSlots: AdSlot[];
  nextAdSlotId?: number;
  shortcuts?: Shortcut[];
  busStops?: BusStop[];
  signals?: Vec2[];
  podium?: CityPodiumConfig;
  streetProps?: CityStreetPropOverrides;
  orbSpawns?: ChaosOrbSpawn[];
  coinSpawns?: CityCoinSpawnConfig;
  parcelSpawns?: CityPointSpawnConfig;
  eventSpawns?: CityEventSpawnConfig;
}
