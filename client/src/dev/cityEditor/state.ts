import {
  CHAOS_PEDESTAL_LANDMARKS,
  applyCityEdits,
  bridgeMidpoint,
  pointInPolygon,
  resolveChaosPedestal,
  type ChaosOrbSpawn,
  type CityData,
  type CityEdits,
  type CityEventKind,
  type CityId,
  type CityPodiumConfig,
  type CoinSiteKind,
  type CollisionWorld,
  type EditorBridge,
  type EditorProp,
  type ManualCoinSite,
  type ManualEventSpawn,
  type ManualPointSpawn,
  type Prop,
  type PropExclusionZone,
  type RampProp,
  type RampStyle,
  type Road,
  type ScatterKind,
  type SmashableKind,
  type SpawnMergeMode,
  type StreetPropPlacement,
  type Vec2,
} from "@taxiworld/shared";
import {
  EDITOR_LAYERS,
  type EditorLayer,
  type EditorSelection,
  type EditorSnapSettings,
  type EditorTool,
  type RoadSnapHit,
} from "./types.ts";

const UNDO_LIMIT = 60;
const LANDMARK_WARNING_DIST = 10;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

let idCounter = 0;
export function nextEditorId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function snapToNearestRoad(
  city: Pick<CityData, "roads">,
  point: Vec2,
  maxDist = 25,
): RoadSnapHit | null {
  let best: RoadSnapHit | null = null;
  for (const road of city.roads) {
    if (road.bridge || road.kind === "pedestrian") continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lenSq));
      const px = a[0] + dx * t;
      const py = a[1] + dy * t;
      const dist = Math.hypot(point[0] - px, point[1] - py);
      if (dist <= maxDist && (!best || dist < best.distance)) {
        best = {
          position: [round1(px), round1(py)],
          heading: round3(Math.atan2(dy, dx)),
          width: road.width,
          ...(road.name ? { name: road.name } : {}),
          distance: dist,
        };
      }
    }
  }
  return best;
}

export function snapPointToGrid(point: Vec2, grid: number): Vec2 {
  if (grid <= 0) return [round2(point[0]), round2(point[1])];
  return [round2(Math.round(point[0] / grid) * grid), round2(Math.round(point[1] / grid) * grid)];
}

export function snapAngleRad(angleRad: number, stepDeg: number): number {
  if (stepDeg <= 0) return round3(angleRad);
  const stepRad = (stepDeg * Math.PI) / 180;
  return round3(Math.round(angleRad / stepRad) * stepRad);
}

export function isBasePropExcluded(prop: Prop, edits: CityEdits): boolean {
  return edits.excludeProps.some(
    (excl) =>
      (!excl.kind || excl.kind === prop.kind) &&
      Math.hypot(prop.position[0] - excl.position[0], prop.position[1] - excl.position[1]) <=
        excl.radius,
  );
}

export function isBaseBridgeExcluded(road: Road, edits: CityEdits): boolean {
  if (!road.bridge) return false;
  const mid = bridgeMidpoint(road.points);
  return edits.excludeBridges.some((excl) => {
    if (Math.hypot(mid[0] - excl.position[0], mid[1] - excl.position[1]) <= excl.radius) {
      return true;
    }
    return road.points.some(
      ([x, y]) => Math.hypot(x - excl.position[0], y - excl.position[1]) <= excl.radius,
    );
  });
}

export class EditorState {
  baseCity: CityData;
  initialEdits: CityEdits;
  edits: CityEdits;
  selection: EditorSelection | null = null;
  tool: EditorTool = { mode: "select" };
  bridgeDraft: Vec2[] = [];
  visibleLayers: Set<EditorLayer>;
  snap: EditorSnapSettings = { ground: true, road: false, grid: 0, rotateDeg: 15, showGrid: true };
  dirty = false;
  undoStack: CityEdits[] = [];
  redoStack: CityEdits[] = [];

  private cachedEditsRef: CityEdits | null = null;
  private cachedBaseRef: CityData | null = null;
  private cachedEffective: CityData | null = null;
  private dragSnapshot: CityEdits | null = null;

  constructor(baseCity: CityData, initialEdits: CityEdits) {
    this.baseCity = baseCity;
    this.initialEdits = structuredClone(initialEdits);
    this.edits = structuredClone(initialEdits);
    this.visibleLayers = new Set(EDITOR_LAYERS.map((layer) => layer.id));
  }

  effectiveCity(): CityData {
    if (
      this.cachedEffective &&
      this.cachedEditsRef === this.edits &&
      this.cachedBaseRef === this.baseCity
    ) {
      return this.cachedEffective;
    }
    this.cachedEffective = applyCityEdits(this.baseCity, this.edits, this.initialEdits);
    this.cachedEditsRef = this.edits;
    this.cachedBaseRef = this.baseCity;
    return this.cachedEffective;
  }

  beginEdit(): void {
    if (!this.dragSnapshot) {
      this.dragSnapshot = structuredClone(this.edits);
    }
  }

  endEdit(): void {
    if (!this.dragSnapshot) return;
    if (JSON.stringify(this.dragSnapshot) !== JSON.stringify(this.edits)) {
      this.pushUndo(this.dragSnapshot);
      this.dirty = true;
    }
    this.dragSnapshot = null;
  }

  commitEdits(next: CityEdits): void {
    this.dragSnapshot = null;
    if (JSON.stringify(this.edits) === JSON.stringify(next)) return;
    this.pushUndo(structuredClone(this.edits));
    this.edits = next;
    this.dirty = true;
  }

  mutateInPlace(mutator: (draft: CityEdits) => void): void {
    const next = structuredClone(this.edits);
    mutator(next);
    this.edits = next;
    if (!this.dragSnapshot) {
      this.dirty = true;
    }
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(structuredClone(this.edits));
    this.edits = prev;
    this.dirty = true;
    this.revalidateSelection();
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(structuredClone(this.edits));
    this.edits = next;
    this.dirty = true;
    this.revalidateSelection();
    return true;
  }

  markSaved(): void {
    this.baseCity = this.effectiveCity();
    this.initialEdits = structuredClone(this.edits);
    this.cachedEditsRef = null;
    this.dirty = false;
  }

  toggleLayer(layer: EditorLayer): boolean {
    if (this.visibleLayers.has(layer)) {
      this.visibleLayers.delete(layer);
      return false;
    }
    this.visibleLayers.add(layer);
    return true;
  }

  addRamp(
    position: Vec2,
    heading: number,
    style: Exclude<RampStyle, "bump"> = "plaza",
  ): RampProp & {
    editorId: string;
  } {
    const editorId = nextEditorId("ramp");
    const ramp: RampProp & { editorId: string } = {
      editorId,
      kind: "ramp",
      style,
      position: [round1(position[0]), round1(position[1])],
      heading: round3(heading),
      length: 10,
      width: 6.8,
      height: style === "park" ? 2.4 : 2.6,
    };
    const next = structuredClone(this.edits);
    next.addProps.push(ramp);
    this.commitEdits(next);
    this.selection = { kind: "addProp", editorId };
    return ramp;
  }

  addSpeedBump(position: Vec2, heading: number, roadWidth = 8): RampProp & { editorId: string } {
    const editorId = nextEditorId("bump");
    const width = round1(Math.min(11, Math.max(4.5, roadWidth - 1)));
    const bump: RampProp & { editorId: string } = {
      editorId,
      kind: "ramp",
      style: "bump",
      position: [round1(position[0]), round1(position[1])],
      heading: round3(heading),
      length: 8,
      width,
      height: 1.25,
    };
    const next = structuredClone(this.edits);
    next.addProps.push(bump);
    this.commitEdits(next);
    this.selection = { kind: "addProp", editorId };
    return bump;
  }

  addSmashableProp(
    position: Vec2,
    heading: number,
    propKind: SmashableKind | "blockade",
  ): EditorProp {
    const editorId = nextEditorId(propKind);
    const pos: Vec2 = [round1(position[0]), round1(position[1])];
    const h = round3(heading);
    const prop: EditorProp =
      propKind === "blockade"
        ? { editorId, kind: "blockade", position: pos, heading: h, width: 6, interior: true }
        : { editorId, kind: propKind, position: pos, heading: h };
    const next = structuredClone(this.edits);
    next.addProps.push(prop);
    this.commitEdits(next);
    this.selection = { kind: "addProp", editorId };
    return prop;
  }

  addStreetProp(position: Vec2, heading: number, kind: ScatterKind): StreetPropPlacement {
    const editorId = nextEditorId("street");
    const item: StreetPropPlacement = {
      editorId,
      kind,
      position: [round1(position[0]), round1(position[1])],
      heading: round3(heading),
    };
    const next = structuredClone(this.edits);
    next.streetProps.add.push(item);
    this.commitEdits(next);
    this.selection = { kind: "streetAdd", editorId };
    return item;
  }

  addStreetExclusion(position: Vec2, radius = 8): PropExclusionZone {
    const editorId = nextEditorId("exclude-street");
    const zone: PropExclusionZone = {
      editorId,
      position: [round1(position[0]), round1(position[1])],
      radius: round1(radius),
    };
    const next = structuredClone(this.edits);
    next.streetProps.exclude.push(zone);
    this.commitEdits(next);
    this.selection = { kind: "streetExclude", editorId };
    return zone;
  }

  addBridge(
    points: readonly Vec2[],
    options: Partial<Omit<EditorBridge, "editorId" | "points">> = {},
  ): EditorBridge {
    if (points.length < 2) {
      throw new Error("A bridge requires at least 2 points.");
    }
    const editorId = nextEditorId("bridge");
    const bridge: EditorBridge = {
      editorId,
      name: options.name ?? `Custom Bridge ${this.edits.addBridges.length + 1}`,
      kind: options.kind ?? "minor",
      width: options.width ?? 6,
      points: points.map(([x, y]) => [round1(x), round1(y)]),
      ...(options.parapets === false ? { parapets: false as const } : {}),
      ...(options.cantilever ? { cantilever: options.cantilever } : {}),
      ...(options.cantileverHeight !== undefined
        ? { cantileverHeight: options.cantileverHeight }
        : {}),
    };
    const next = structuredClone(this.edits);
    next.addBridges.push(bridge);
    this.commitEdits(next);
    this.selection = { kind: "addBridge", editorId };
    return bridge;
  }

  setPodium(config: CityPodiumConfig | null): void {
    const next = structuredClone(this.edits);
    next.podium = config
      ? {
          position: [round1(config.position[0]), round1(config.position[1])],
          ...(config.heading !== undefined ? { heading: round3(config.heading) } : {}),
          ...(config.lookAt
            ? { lookAt: [round1(config.lookAt[0]), round1(config.lookAt[1])] as Vec2 }
            : {}),
          ...(config.keepouts ? { keepouts: config.keepouts } : {}),
        }
      : null;
    this.commitEdits(next);
    this.selection = config ? { kind: "podium" } : null;
  }

  addOrbSpawn(
    position: Vec2,
    options: Partial<Omit<ChaosOrbSpawn, "editorId" | "position">> = {},
  ): ChaosOrbSpawn {
    const editorId = nextEditorId("orb");
    const orb: ChaosOrbSpawn = {
      editorId,
      name: options.name ?? `Orb Spawn ${this.edits.orbSpawns.length + 1}`,
      position: [round1(position[0]), round1(position[1])],
      claimRadius: options.claimRadius ?? 6.5,
      ...(options.height !== undefined ? { height: round1(options.height) } : {}),
      ...(options.airborne ? { airborne: true } : {}),
    };
    const next = structuredClone(this.edits);
    next.orbSpawns.push(orb);
    this.commitEdits(next);
    this.selection = { kind: "orb", editorId };
    return orb;
  }

  importDefaultOrbs(cityId: CityId, dropoffs?: readonly (Vec2 | null)[]): ChaosOrbSpawn[] {
    if (this.edits.orbSpawns.length > 0) return this.edits.orbSpawns;
    const preferred = CHAOS_PEDESTAL_LANDMARKS[cityId];
    const indices = preferred
      ? preferred
          .map((id) => this.baseCity.landmarks.findIndex((l) => l.id === id))
          .filter((idx) => idx >= 0)
      : this.baseCity.landmarks.map((_, idx) => idx);
    const imported: ChaosOrbSpawn[] = [];
    for (const index of indices) {
      const resolved = resolveChaosPedestal(
        { id: cityId, data: { landmarks: this.baseCity.landmarks }, dropoffs },
        index,
      );
      if (!resolved) continue;
      imported.push({
        editorId: nextEditorId("orb"),
        name: resolved.name,
        position: [round1(resolved.position[0]), round1(resolved.position[1])],
        claimRadius: resolved.claimRadius,
        ...(resolved.height !== undefined ? { height: resolved.height } : {}),
        ...(resolved.airborne ? { airborne: true } : {}),
      });
    }
    if (imported.length === 0) return [];
    const next = structuredClone(this.edits);
    next.orbSpawns = imported;
    this.commitEdits(next);
    this.selection = { kind: "orb", editorId: imported[0]!.editorId };
    return imported;
  }

  addCoinSpawn(
    position: Vec2,
    heading: number,
    shape: "trail" | "ring" = "trail",
    kind: CoinSiteKind = "major",
  ): ManualCoinSite {
    const editorId = nextEditorId("coin");
    const site: ManualCoinSite = {
      editorId,
      kind,
      shape,
      position: [round1(position[0]), round1(position[1])],
      heading: round3(heading),
      count: shape === "ring" ? 6 : 5,
    };
    const next = structuredClone(this.edits);
    next.coinSpawns.manual.push(site);
    this.commitEdits(next);
    this.selection = { kind: "coin", editorId };
    return site;
  }

  addParcelSpawn(position: Vec2, label?: string): ManualPointSpawn {
    const editorId = nextEditorId("parcel");
    const spawn: ManualPointSpawn = {
      editorId,
      position: [round1(position[0]), round1(position[1])],
      ...(label ? { label } : {}),
    };
    const next = structuredClone(this.edits);
    next.parcelSpawns.manual.push(spawn);
    this.commitEdits(next);
    this.selection = { kind: "parcel", editorId };
    return spawn;
  }

  addEventSpawn(
    position: Vec2,
    heading: number,
    kind: CityEventKind = "roadworks",
    roadWidth = 8,
    street?: string,
  ): ManualEventSpawn {
    const editorId = nextEditorId("event");
    const ev: ManualEventSpawn = {
      editorId,
      kind,
      position: [round1(position[0]), round1(position[1])],
      heading: round3(heading),
      length: kind === "roadworks" ? 40 : 24,
      roadWidth: round1(roadWidth),
      ...(street ? { street } : {}),
    };
    const next = structuredClone(this.edits);
    next.eventSpawns.manual.push(ev);
    this.commitEdits(next);
    this.selection = { kind: "event", editorId };
    return ev;
  }

  setMergeMode(category: "coins" | "parcels" | "events", mode: SpawnMergeMode): void {
    const next = structuredClone(this.edits);
    if (category === "coins") next.coinSpawns.mode = mode;
    else if (category === "parcels") next.parcelSpawns.mode = mode;
    else next.eventSpawns.mode = mode;
    this.commitEdits(next);
  }

  promoteAutoPropToEdit(basePropIndex: number, live = false): EditorProp | null {
    const original = this.baseCity.props[basePropIndex];
    if (!original || original.editorId) return null;
    const editorId = nextEditorId(original.kind);
    const cloned: EditorProp = { ...structuredClone(original), editorId };
    const applyPromotion = (draft: CityEdits) => {
      draft.excludeProps.push({
        id: nextEditorId("excl-prop"),
        position: [original.position[0], original.position[1]],
        radius: 0.5,
        kind: original.kind,
        original: structuredClone(original),
      });
      draft.addProps.push(cloned);
    };
    if (live) {
      this.beginEdit();
      this.mutateInPlace(applyPromotion);
    } else {
      const next = structuredClone(this.edits);
      applyPromotion(next);
      this.commitEdits(next);
    }
    this.selection = { kind: "addProp", editorId };
    return cloned;
  }

  promoteAutoStreetPropToEdit(
    item: { kind: ScatterKind; position: Vec2; heading: number },
    live = false,
  ): StreetPropPlacement {
    const editorId = nextEditorId("street");
    const exclId = nextEditorId("excl-street");
    const cloned: StreetPropPlacement = {
      editorId,
      kind: item.kind,
      position: [round1(item.position[0]), round1(item.position[1])],
      heading: round3(item.heading),
    };
    const applyPromotion = (draft: CityEdits) => {
      draft.streetProps.exclude.push({
        editorId: exclId,
        position: [round2(item.position[0]), round2(item.position[1])],
        radius: 0.6,
        kinds: [item.kind],
      });
      draft.streetProps.add.push(cloned);
    };
    if (live) {
      this.beginEdit();
      this.mutateInPlace(applyPromotion);
    } else {
      const next = structuredClone(this.edits);
      applyPromotion(next);
      this.commitEdits(next);
    }
    this.selection = { kind: "streetAdd", editorId };
    return cloned;
  }

  suppressAutoStreetProp(item: { kind: ScatterKind; position: Vec2; heading: number }): boolean {
    const next = structuredClone(this.edits);
    next.streetProps.exclude.push({
      editorId: nextEditorId("excl-street"),
      position: [round2(item.position[0]), round2(item.position[1])],
      radius: 0.6,
      kinds: [item.kind],
    });
    this.commitEdits(next);
    this.selection = null;
    return true;
  }

  duplicateAutoStreetProp(item: {
    kind: ScatterKind;
    position: Vec2;
    heading: number;
  }): StreetPropPlacement {
    return this.addStreetProp(
      [item.position[0] + 3, item.position[1] + 3],
      item.heading,
      item.kind,
    );
  }

  updatePropFields(
    target: { kind: "addProp"; editorId: string } | { kind: "autoProp"; index: number },
    patch: { x?: number; y?: number; heading?: number; width?: number; smashKind?: SmashableKind },
  ): EditorProp | null {
    let editorId: string;
    if (target.kind === "autoProp") {
      const promoted = this.promoteAutoPropToEdit(target.index, false);
      if (!promoted) return null;
      editorId = promoted.editorId;
    } else {
      editorId = target.editorId;
    }

    const next = structuredClone(this.edits);
    const prop = next.addProps.find((p) => p.editorId === editorId);
    if (!prop) return null;
    if (patch.x !== undefined && Number.isFinite(patch.x)) {
      prop.position = [round1(patch.x), prop.position[1]];
    }
    if (patch.y !== undefined && Number.isFinite(patch.y)) {
      prop.position = [prop.position[0], round1(patch.y)];
    }
    if (patch.heading !== undefined && Number.isFinite(patch.heading)) {
      prop.heading = round3(patch.heading);
    }
    if (patch.width !== undefined && Number.isFinite(patch.width) && patch.width > 0) {
      if (prop.kind === "blockade" || prop.kind === "ramp") {
        prop.width = round1(patch.width);
      }
    }
    if (patch.smashKind !== undefined && prop.kind !== "ramp" && prop.kind !== "blockade") {
      prop.kind = patch.smashKind;
    }
    this.commitEdits(next);
    this.selection = { kind: "addProp", editorId };
    return prop;
  }

  updateRampDimensions(
    target: { kind: "addProp"; editorId: string } | { kind: "autoProp"; index: number },
    patch: { length?: number; width?: number; height?: number; style?: RampStyle },
    live = false,
  ): (RampProp & { editorId: string }) | null {
    let editorId: string;
    if (target.kind === "autoProp") {
      const promoted = this.promoteAutoPropToEdit(target.index, live);
      if (!promoted || promoted.kind !== "ramp") return null;
      editorId = promoted.editorId;
    } else {
      editorId = target.editorId;
    }

    const applyPatch = (draft: CityEdits): (RampProp & { editorId: string }) | null => {
      const prop = draft.addProps.find((p) => p.editorId === editorId);
      if (!prop || prop.kind !== "ramp") return null;
      const nextStyle = patch.style ?? prop.style ?? "plaza";
      if (patch.style !== undefined) {
        prop.style = patch.style;
      }
      if (patch.length !== undefined && Number.isFinite(patch.length)) {
        prop.length = Math.min(40, Math.max(2, round1(patch.length)));
      }
      if (patch.width !== undefined && Number.isFinite(patch.width)) {
        prop.width = Math.min(20, Math.max(2, round1(patch.width)));
      }
      const minH = nextStyle === "bump" ? 0.15 : 0.2;
      const maxH = nextStyle === "bump" ? 4 : 12;
      if (patch.height !== undefined && Number.isFinite(patch.height)) {
        prop.height = Math.min(maxH, Math.max(minH, round2(patch.height)));
      } else if (patch.style !== undefined) {
        prop.height = Math.min(maxH, Math.max(minH, prop.height));
      }
      return prop;
    };

    if (live) {
      this.beginEdit();
      let updated: (RampProp & { editorId: string }) | null = null;
      this.mutateInPlace((draft) => {
        updated = applyPatch(draft);
      });
      return updated;
    }
    const next = structuredClone(this.edits);
    const updated = applyPatch(next);
    if (!updated) return null;
    this.commitEdits(next);
    return updated;
  }

  suppressAutoCoinSite(anchor: Vec2): void {
    const next = structuredClone(this.edits);
    next.coinSpawns.exclude = [
      ...(next.coinSpawns.exclude ?? []),
      { position: [round1(anchor[0]), round1(anchor[1])], radius: 2.5 },
    ];
    this.commitEdits(next);
    this.selection = null;
  }

  suppressSelected(autoCoinAnchor?: Vec2): boolean {
    const sel = this.selection;
    if (!sel) return false;
    const next = structuredClone(this.edits);
    switch (sel.kind) {
      case "addProp":
        next.addProps = next.addProps.filter((p) => p.editorId !== sel.editorId);
        this.selection = null;
        break;
      case "autoProp": {
        const original = this.baseCity.props[sel.index];
        if (!original || original.editorId) return false;
        next.excludeProps.push({
          id: nextEditorId("excl-prop"),
          position: [...original.position],
          radius: 0.5,
          kind: original.kind,
          original: structuredClone(original),
        });
        this.selection = null;
        break;
      }
      case "addBridge":
        next.addBridges = next.addBridges.filter((b) => b.editorId !== sel.editorId);
        this.selection = null;
        break;
      case "bridgeVertex": {
        const bridge = next.addBridges.find((b) => b.editorId === sel.editorId);
        if (!bridge) return false;
        if (bridge.points.length > 2) {
          bridge.points.splice(sel.vertexIndex, 1);
          this.selection = { kind: "addBridge", editorId: sel.editorId };
        } else {
          next.addBridges = next.addBridges.filter((b) => b.editorId !== sel.editorId);
          this.selection = null;
        }
        break;
      }
      case "autoBridge": {
        const road = this.baseCity.roads[sel.roadIndex];
        if (!road || !road.bridge || road.editorId) return false;
        next.excludeBridges.push({
          id: nextEditorId("excl-bridge"),
          position: bridgeMidpoint(road.points),
          radius: 1.5,
          ...(road.name ? { name: road.name } : {}),
          original: structuredClone(road),
        });
        this.selection = null;
        break;
      }
      case "streetAdd":
        next.streetProps.add = next.streetProps.add.filter((p) => p.editorId !== sel.editorId);
        this.selection = null;
        break;
      case "streetExclude":
        next.streetProps.exclude = next.streetProps.exclude.filter(
          (p) => p.editorId !== sel.editorId,
        );
        this.selection = null;
        break;
      case "podium":
        next.podium = null;
        this.selection = null;
        break;
      case "orb":
        next.orbSpawns = next.orbSpawns.filter((o) => o.editorId !== sel.editorId);
        this.selection = null;
        break;
      case "coin":
        next.coinSpawns.manual = next.coinSpawns.manual.filter((c) => c.editorId !== sel.editorId);
        this.selection = null;
        break;
      case "autoCoin":
        if (!autoCoinAnchor) return false;
        next.coinSpawns.exclude = [
          ...(next.coinSpawns.exclude ?? []),
          { position: [round1(autoCoinAnchor[0]), round1(autoCoinAnchor[1])], radius: 2.5 },
        ];
        this.selection = null;
        break;
      case "parcel":
        next.parcelSpawns.manual = next.parcelSpawns.manual.filter(
          (p) => p.editorId !== sel.editorId,
        );
        this.selection = null;
        break;
      case "autoParcel": {
        const pt = this.baseCity.spawnPoints[sel.spawnIndex];
        if (!pt) return false;
        next.parcelSpawns.exclude = [
          ...(next.parcelSpawns.exclude ?? []),
          { position: [...pt], radius: 2 },
        ];
        this.selection = null;
        break;
      }
      case "event":
        next.eventSpawns.manual = next.eventSpawns.manual.filter(
          (e) => e.editorId !== sel.editorId,
        );
        this.selection = null;
        break;
    }
    this.commitEdits(next);
    return true;
  }

  restorePropExclusion(id: string): boolean {
    if (!this.edits.excludeProps.some((e) => e.id === id)) return false;
    const next = structuredClone(this.edits);
    next.excludeProps = next.excludeProps.filter((e) => e.id !== id);
    this.commitEdits(next);
    return true;
  }

  restoreBridgeExclusion(id: string): boolean {
    if (!this.edits.excludeBridges.some((e) => e.id === id)) return false;
    const next = structuredClone(this.edits);
    next.excludeBridges = next.excludeBridges.filter((e) => e.id !== id);
    this.commitEdits(next);
    return true;
  }

  duplicateSelected(): boolean {
    const sel = this.selection;
    if (!sel) return false;
    const next = structuredClone(this.edits);
    switch (sel.kind) {
      case "addProp": {
        const src = next.addProps.find((p) => p.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId(src.kind);
        next.addProps.push({
          ...src,
          editorId,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "addProp", editorId };
        return true;
      }
      case "autoProp": {
        const src = this.baseCity.props[sel.index];
        if (!src) return false;
        const editorId = nextEditorId(src.kind);
        next.addProps.push({
          ...structuredClone(src),
          editorId,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "addProp", editorId };
        return true;
      }
      case "addBridge": {
        const src = next.addBridges.find((b) => b.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId("bridge");
        next.addBridges.push({
          ...src,
          editorId,
          name: src.name ? `${src.name} Copy` : undefined,
          points: src.points.map(([x, y]) => [round1(x + 3), round1(y + 3)]),
        });
        this.commitEdits(next);
        this.selection = { kind: "addBridge", editorId };
        return true;
      }
      case "streetAdd": {
        const src = next.streetProps.add.find((p) => p.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId("street");
        next.streetProps.add.push({
          ...src,
          editorId,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "streetAdd", editorId };
        return true;
      }
      case "streetExclude": {
        const src = next.streetProps.exclude.find((p) => p.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId("exclude-street");
        next.streetProps.exclude.push({
          ...src,
          editorId,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "streetExclude", editorId };
        return true;
      }
      case "orb": {
        const src = next.orbSpawns.find((o) => o.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId("orb");
        next.orbSpawns.push({
          ...src,
          editorId,
          name: `${src.name} Copy`,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "orb", editorId };
        return true;
      }
      case "coin": {
        const src = next.coinSpawns.manual.find((c) => c.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId("coin");
        next.coinSpawns.manual.push({
          ...src,
          editorId,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "coin", editorId };
        return true;
      }
      case "parcel": {
        const src = next.parcelSpawns.manual.find((p) => p.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId("parcel");
        next.parcelSpawns.manual.push({
          ...src,
          editorId,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "parcel", editorId };
        return true;
      }
      case "event": {
        const src = next.eventSpawns.manual.find((e) => e.editorId === sel.editorId);
        if (!src) return false;
        const editorId = nextEditorId("event");
        next.eventSpawns.manual.push({
          ...src,
          editorId,
          position: [round1(src.position[0] + 3), round1(src.position[1] + 3)],
        });
        this.commitEdits(next);
        this.selection = { kind: "event", editorId };
        return true;
      }
      default:
        return false;
    }
  }

  selectionPose(
    city: CityData,
    world: Pick<CollisionWorld, "groundHeight" | "terrainHeight">,
  ): { position: Vec2; height: number; heading: number } | null {
    const sel = this.selection;
    if (!sel) return null;
    switch (sel.kind) {
      case "addProp": {
        const prop = this.edits.addProps.find((p) => p.editorId === sel.editorId);
        if (!prop) return null;
        return {
          position: prop.position,
          height: world.groundHeight(prop.position[0], prop.position[1]),
          heading: prop.heading,
        };
      }
      case "autoProp": {
        const prop = this.baseCity.props[sel.index];
        if (!prop) return null;
        return {
          position: prop.position,
          height: world.groundHeight(prop.position[0], prop.position[1]),
          heading: prop.heading,
        };
      }
      case "addBridge": {
        const bridge = this.edits.addBridges.find((b) => b.editorId === sel.editorId);
        if (!bridge) return null;
        const mid = bridgeMidpoint(bridge.points);
        const first = bridge.points[0]!;
        const last = bridge.points.at(-1)!;
        return {
          position: mid,
          height: world.groundHeight(mid[0], mid[1]),
          heading: Math.atan2(last[1] - first[1], last[0] - first[0]),
        };
      }
      case "bridgeVertex": {
        const bridge = this.edits.addBridges.find((b) => b.editorId === sel.editorId);
        const pt = bridge?.points[sel.vertexIndex];
        if (!pt) return null;
        return { position: pt, height: world.groundHeight(pt[0], pt[1]), heading: 0 };
      }
      case "autoBridge": {
        const road = this.baseCity.roads[sel.roadIndex];
        if (!road) return null;
        const mid = bridgeMidpoint(road.points);
        return { position: mid, height: world.groundHeight(mid[0], mid[1]), heading: 0 };
      }
      case "streetAdd": {
        const item = this.edits.streetProps.add.find((p) => p.editorId === sel.editorId);
        if (!item) return null;
        return {
          position: item.position,
          height: world.groundHeight(item.position[0], item.position[1]),
          heading: item.heading,
        };
      }
      case "streetExclude": {
        const item = this.edits.streetProps.exclude.find((p) => p.editorId === sel.editorId);
        if (!item) return null;
        return {
          position: item.position,
          height: world.groundHeight(item.position[0], item.position[1]),
          heading: 0,
        };
      }
      case "podium": {
        if (!this.edits.podium) return null;
        const pos = this.edits.podium.position;
        return {
          position: pos,
          height: world.groundHeight(pos[0], pos[1]),
          heading: this.edits.podium.heading ?? 0,
        };
      }
      case "orb": {
        const orb = this.edits.orbSpawns.find((o) => o.editorId === sel.editorId);
        if (!orb) return null;
        return {
          position: orb.position,
          height: orb.height ?? world.groundHeight(orb.position[0], orb.position[1]) + 3.2,
          heading: 0,
        };
      }
      case "coin": {
        const coin = this.edits.coinSpawns.manual.find((c) => c.editorId === sel.editorId);
        if (!coin) return null;
        return {
          position: coin.position,
          height: world.groundHeight(coin.position[0], coin.position[1]) + (coin.lift ?? 1),
          heading: coin.heading,
        };
      }
      case "parcel": {
        const parcel = this.edits.parcelSpawns.manual.find((p) => p.editorId === sel.editorId);
        if (!parcel) return null;
        return {
          position: parcel.position,
          height: world.groundHeight(parcel.position[0], parcel.position[1]) + 1,
          heading: 0,
        };
      }
      case "autoParcel": {
        const pt = city.spawnPoints[sel.spawnIndex];
        if (!pt) return null;
        return { position: pt, height: world.groundHeight(pt[0], pt[1]) + 1, heading: 0 };
      }
      case "event": {
        const ev = this.edits.eventSpawns.manual.find((e) => e.editorId === sel.editorId);
        if (!ev) return null;
        return {
          position: ev.position,
          height: world.groundHeight(ev.position[0], ev.position[1]),
          heading: ev.heading,
        };
      }
      case "autoCoin":
      case "autoStreetProp":
        return null;
    }
  }

  placementWarnings(
    city: Pick<CityData, "buildings" | "landmarks">,
    world: Pick<CollisionWorld, "isInWater">,
    selection: EditorSelection | null = this.selection,
  ): string[] {
    if (!selection) return [];
    let pos: Vec2 | undefined;
    let checkWater = true;
    let checkBuilding = true;
    let checkLandmark = true;

    if (selection.kind === "addProp") {
      pos = this.edits.addProps.find((p) => p.editorId === selection.editorId)?.position;
    } else if (selection.kind === "streetAdd") {
      pos = this.edits.streetProps.add.find((p) => p.editorId === selection.editorId)?.position;
    } else if (selection.kind === "podium") {
      pos = this.edits.podium?.position;
      checkLandmark = false;
    } else if (selection.kind === "orb") {
      const orb = this.edits.orbSpawns.find((o) => o.editorId === selection.editorId);
      pos = orb?.position;
      if (orb?.airborne) {
        checkWater = false;
        checkBuilding = false;
      }
      checkLandmark = false;
    } else if (selection.kind === "coin") {
      pos = this.edits.coinSpawns.manual.find((c) => c.editorId === selection.editorId)?.position;
      checkLandmark = false;
    } else if (selection.kind === "parcel") {
      pos = this.edits.parcelSpawns.manual.find((p) => p.editorId === selection.editorId)?.position;
      checkLandmark = false;
    } else if (selection.kind === "event") {
      pos = this.edits.eventSpawns.manual.find((e) => e.editorId === selection.editorId)?.position;
      checkLandmark = false;
    }

    if (!pos) return [];
    const warnings: string[] = [];
    if (checkBuilding && city.buildings.some((b) => pointInPolygon(pos[0], pos[1], b.footprint))) {
      warnings.push("Inside building footprint");
    }
    if (checkWater && world.isInWater(pos[0], pos[1])) {
      warnings.push("Over water");
    }
    if (
      checkLandmark &&
      city.landmarks.some(
        (l) => Math.hypot(l.position[0] - pos[0], l.position[1] - pos[1]) < LANDMARK_WARNING_DIST,
      )
    ) {
      warnings.push(`Within ${LANDMARK_WARNING_DIST}m of landmark`);
    }
    return warnings;
  }

  private pushUndo(snapshot: CityEdits): void {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > UNDO_LIMIT) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private revalidateSelection(): void {
    const sel = this.selection;
    if (!sel) return;
    const exists = (() => {
      switch (sel.kind) {
        case "addProp":
          return this.edits.addProps.some((p) => p.editorId === sel.editorId);
        case "addBridge":
        case "bridgeVertex":
          return this.edits.addBridges.some((b) => b.editorId === sel.editorId);
        case "streetAdd":
          return this.edits.streetProps.add.some((p) => p.editorId === sel.editorId);
        case "streetExclude":
          return this.edits.streetProps.exclude.some((p) => p.editorId === sel.editorId);
        case "podium":
          return this.edits.podium !== null;
        case "orb":
          return this.edits.orbSpawns.some((o) => o.editorId === sel.editorId);
        case "coin":
          return this.edits.coinSpawns.manual.some((c) => c.editorId === sel.editorId);
        case "parcel":
          return this.edits.parcelSpawns.manual.some((p) => p.editorId === sel.editorId);
        case "event":
          return this.edits.eventSpawns.manual.some((e) => e.editorId === sel.editorId);
        default:
          return true;
      }
    })();
    if (!exists) this.selection = null;
  }
}
