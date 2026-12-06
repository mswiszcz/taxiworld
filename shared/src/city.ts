export type Vec2 = [number, number];

export type RoadKind = "major" | "minor" | "service" | "pedestrian";
export type AreaKind = "park" | "water" | "plaza";

export interface Road {
  kind: RoadKind;
  width: number;
  bridge: boolean;
  parapets?: false;
  oneway?: true;
  name?: string;
  points: Vec2[];
}

export interface Building {
  height: number;
  base: number;
  footprint: Vec2[];
  party?: number[];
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

export interface RampProp {
  kind: "ramp";
  position: Vec2;
  heading: number;
  length: number;
  width: number;
  height: number;
}

export type SmashableKind = "stall" | "bin" | "bollard" | "cone" | "barrier";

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
}

export interface CityData {
  id: string;
  name: string;
  attribution: string;
  origin: { lat: number; lon: number };
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  roads: Road[];
  buildings: Building[];
  areas: Area[];
  landmarks: Landmark[];
  spawnPoints: Vec2[];
  terrain: Terrain;
  props: Prop[];
  perimeter: Vec2[][];
  adSlots: AdSlot[];
  nextAdSlotId?: number;
  shortcuts?: Shortcut[];
}
