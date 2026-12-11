export type Vec2 = [number, number];

export type RoadKind = "major" | "minor" | "service" | "pedestrian";
export type AreaKind = "park" | "water" | "plaza";
export type EndCapKind = "open" | "culdesac" | "square";
export type BuildingRole = "church" | "civic";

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
}

export type SmashableKind =
  "stall" | "bin" | "bollard" | "cone" | "barrier" | "bump_sign" | "road_end_sign";

export interface SmashableProp {
  kind: SmashableKind;
  position: Vec2;
  heading: number;
}

export interface BlockadeProp {
  kind: "blockade";
  position: Vec2;
  heading: number;
  width: number;
  /** True when placed inside the city bounds on a dead-end mouth (not on the outer perimeter). */
  interior?: true;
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
}
