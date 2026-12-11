import type {
  CityEventKind,
  CityMood,
  CoinSiteKind,
  RampStyle,
  ScatterKind,
  SmashableKind,
  Vec2,
} from "@taxiworld/shared";

export const CITY_EDITOR_API_PREFIX = "/__dev/city-editor";

export type EditorLayer =
  | "ramps"
  | "bumps"
  | "props"
  | "streetProps"
  | "streetExclusions"
  | "podium"
  | "bridges"
  | "orbs"
  | "coins"
  | "parcels"
  | "events";

export const EDITOR_LAYERS: readonly {
  id: EditorLayer;
  label: string;
  color: string;
}[] = [
  { id: "ramps", label: "Ramps", color: "#fbbf24" },
  { id: "bumps", label: "Speed Bumps", color: "#f97316" },
  { id: "props", label: "Gameplay Props", color: "#a3e635" },
  { id: "streetProps", label: "Street Props", color: "#34d399" },
  { id: "streetExclusions", label: "Prop Exclusions", color: "#f87171" },
  { id: "podium", label: "End Game Stage", color: "#facc15" },
  { id: "bridges", label: "Bridges", color: "#38bdf8" },
  { id: "orbs", label: "Chaos Orbs", color: "#c084fc" },
  { id: "coins", label: "Coin Spawns", color: "#f59e0b" },
  { id: "parcels", label: "Gift Spawns", color: "#ec4899" },
  { id: "events", label: "City Events", color: "#ef4444" },
];

export type EditorSelection =
  | { kind: "addProp"; editorId: string }
  | { kind: "autoProp"; index: number }
  | { kind: "addBridge"; editorId: string }
  | { kind: "bridgeVertex"; editorId: string; vertexIndex: number }
  | { kind: "autoBridge"; roadIndex: number }
  | { kind: "streetAdd"; editorId: string }
  | { kind: "autoStreetProp"; index: number }
  | { kind: "streetExclude"; editorId: string }
  | { kind: "podium" }
  | { kind: "orb"; editorId: string }
  | { kind: "coin"; editorId: string }
  | { kind: "autoCoin"; siteIndex: number }
  | { kind: "parcel"; editorId: string }
  | { kind: "autoParcel"; spawnIndex: number }
  | { kind: "event"; editorId: string };

export type PlacementPreset =
  | { category: "ramp"; style: Exclude<RampStyle, "bump"> }
  | { category: "bump" }
  | { category: "smashable"; propKind: SmashableKind | "blockade" }
  | { category: "streetProp"; propKind: ScatterKind }
  | { category: "streetExclusion"; radius: number }
  | { category: "bridge" }
  | { category: "podium" }
  | { category: "orb" }
  | { category: "coin"; shape: "trail" | "ring"; siteKind: CoinSiteKind }
  | { category: "parcel" }
  | { category: "event"; eventKind: CityEventKind };

export type EditorTool = { mode: "select" } | { mode: "place"; preset: PlacementPreset };

export type CameraMode = "fly" | "topdown" | "podium";
export type GizmoMode = "translate" | "rotate" | "scale";

export interface EditorSnapSettings {
  ground: boolean;
  road: boolean;
  grid: number;
  rotateDeg: number;
  showGrid: boolean;
}

export interface RoadSnapHit {
  position: Vec2;
  heading: number;
  width: number;
  name?: string;
  distance: number;
}

export interface EditorSessionInfo {
  cityId: string;
  mood: CityMood;
  cameraMode: CameraMode;
  gizmoMode: GizmoMode;
  previewAutoEvents: boolean;
}
