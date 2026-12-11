import { z } from "zod";
import {
  CITY_EVENT_KINDS,
  COIN_SITE_KINDS,
  SCATTER_KINDS,
  type BlockadeProp,
  type ChaosOrbSpawn,
  type CityCoinSpawnConfig,
  type CityData,
  type CityEventSpawnConfig,
  type CityPointSpawnConfig,
  type CityPodiumConfig,
  type CityStreetPropOverrides,
  type Prop,
  type PropExclusionZone,
  type RampProp,
  type Road,
  type RoadKind,
  type ScatterKind,
  type SmashableProp,
  type StreetPropPlacement,
  type Vec2,
} from "./city.ts";

export interface PropExclusion {
  id: string;
  position: Vec2;
  radius: number;
  kind?: Prop["kind"];
  original?: Prop;
}

export interface BridgeExclusion {
  id: string;
  position: Vec2;
  radius: number;
  name?: string;
  original?: Road;
}

export interface EditorBridge {
  editorId: string;
  name?: string;
  kind: RoadKind;
  width: number;
  points: Vec2[];
  parapets?: false;
  cantilever?: "start" | "end";
  cantileverHeight?: number;
}

export interface CityEdits {
  version: 1;
  addProps: (Prop & { editorId: string })[];
  excludeProps: PropExclusion[];
  addBridges: EditorBridge[];
  excludeBridges: BridgeExclusion[];
  streetProps: { add: StreetPropPlacement[]; exclude: PropExclusionZone[] };
  podium: CityPodiumConfig | null;
  orbSpawns: ChaosOrbSpawn[];
  coinSpawns: CityCoinSpawnConfig;
  parcelSpawns: CityPointSpawnConfig;
  eventSpawns: CityEventSpawnConfig;
}

export function emptyCityEdits(): CityEdits {
  return {
    version: 1,
    addProps: [],
    excludeProps: [],
    addBridges: [],
    excludeBridges: [],
    streetProps: { add: [], exclude: [] },
    podium: null,
    orbSpawns: [],
    coinSpawns: { mode: "merge", manual: [], exclude: [] },
    parcelSpawns: { mode: "merge", manual: [], exclude: [] },
    eventSpawns: { mode: "merge", manual: [], exclude: [] },
  };
}

const finiteNum = z.number().finite();
const posNum = z.number().finite().positive();
const vec2Schema = z.tuple([finiteNum, finiteNum]);
const roadKindSchema = z.enum(["major", "minor", "service", "pedestrian"]);
const rampStyleSchema = z.enum(["park", "plaza", "bump"]);
const smashableKindSchema = z.enum([
  "stall",
  "bin",
  "bollard",
  "cone",
  "barrier",
  "bump_sign",
  "road_end_sign",
]);
const propKindSchema = z.enum([
  "ramp",
  "stall",
  "bin",
  "bollard",
  "cone",
  "barrier",
  "bump_sign",
  "road_end_sign",
  "blockade",
]);
const scatterKindSchema = z.enum(SCATTER_KINDS);
const coinSiteKindSchema = z.enum(COIN_SITE_KINDS);
const cityEventKindSchema = z.enum(CITY_EVENT_KINDS);
const mergeModeSchema = z.enum(["merge", "manual"]);

const rampBaseFields = {
  kind: z.literal("ramp"),
  style: rampStyleSchema.optional(),
  position: vec2Schema,
  heading: finiteNum,
  length: posNum,
  width: posNum,
  height: posNum,
};

const smashableBaseFields = {
  kind: smashableKindSchema,
  position: vec2Schema,
  heading: finiteNum,
};

const blockadeBaseFields = {
  kind: z.literal("blockade"),
  position: vec2Schema,
  heading: finiteNum,
  width: posNum,
  interior: z.literal(true).optional(),
};

const basePropSchema: z.ZodType<Prop> = z.discriminatedUnion("kind", [
  z.object({ ...rampBaseFields, editorId: z.string().min(1).optional() }),
  z.object({ ...smashableBaseFields, editorId: z.string().min(1).optional() }),
  z.object({ ...blockadeBaseFields, editorId: z.string().min(1).optional() }),
]);

const editorPropSchema: z.ZodType<Prop & { editorId: string }> = z.discriminatedUnion("kind", [
  z.object({ ...rampBaseFields, editorId: z.string().min(1) }),
  z.object({ ...smashableBaseFields, editorId: z.string().min(1) }),
  z.object({ ...blockadeBaseFields, editorId: z.string().min(1) }),
]);

const roadSchema: z.ZodType<Road> = z.object({
  kind: roadKindSchema,
  width: posNum,
  bridge: z.boolean(),
  parapets: z.literal(false).optional(),
  cantilever: z.enum(["start", "end"]).optional(),
  cantileverHeight: finiteNum.optional(),
  oneway: z.literal(true).optional(),
  deadEnd: z.literal(true).optional(),
  lanesForward: z.number().int().nonnegative().optional(),
  lanesBackward: z.number().int().nonnegative().optional(),
  level: z.number().int().optional(),
  crossings: z.array(finiteNum).optional(),
  endCaps: z
    .tuple([z.enum(["open", "culdesac", "square"]), z.enum(["open", "culdesac", "square"])])
    .optional(),
  name: z.string().optional(),
  editorId: z.string().min(1).optional(),
  points: z.array(vec2Schema).min(2),
});

const spawnExclusionSchema = z.object({
  position: vec2Schema,
  radius: posNum,
});

export const cityEditsSchema: z.ZodType<CityEdits> = z.object({
  version: z.literal(1),
  addProps: z.array(editorPropSchema),
  excludeProps: z.array(
    z.object({
      id: z.string().min(1),
      position: vec2Schema,
      radius: posNum,
      kind: propKindSchema.optional(),
      original: basePropSchema.optional(),
    }),
  ),
  addBridges: z.array(
    z.object({
      editorId: z.string().min(1),
      name: z.string().optional(),
      kind: roadKindSchema,
      width: posNum,
      points: z.array(vec2Schema).min(2),
      parapets: z.literal(false).optional(),
      cantilever: z.enum(["start", "end"]).optional(),
      cantileverHeight: finiteNum.optional(),
    }),
  ),
  excludeBridges: z.array(
    z.object({
      id: z.string().min(1),
      position: vec2Schema,
      radius: posNum,
      name: z.string().optional(),
      original: roadSchema.optional(),
    }),
  ),
  streetProps: z.object({
    add: z.array(
      z.object({
        editorId: z.string().min(1),
        kind: scatterKindSchema,
        position: vec2Schema,
        heading: finiteNum,
      }),
    ),
    exclude: z.array(
      z.object({
        editorId: z.string().min(1),
        position: vec2Schema,
        radius: posNum,
        kinds: z.array(scatterKindSchema).optional(),
      }),
    ),
  }),
  podium: z
    .object({
      position: vec2Schema,
      heading: finiteNum.optional(),
      lookAt: vec2Schema.optional(),
      keepouts: z
        .array(
          z.object({
            position: vec2Schema,
            radius: posNum,
          }),
        )
        .optional(),
    })
    .nullable(),
  orbSpawns: z.array(
    z.object({
      editorId: z.string().min(1),
      name: z.string().min(1),
      position: vec2Schema,
      height: finiteNum.optional(),
      claimRadius: posNum.optional(),
      airborne: z.boolean().optional(),
    }),
  ),
  coinSpawns: z.object({
    mode: mergeModeSchema,
    manual: z.array(
      z.object({
        editorId: z.string().min(1),
        kind: coinSiteKindSchema,
        shape: z.enum(["trail", "ring"]),
        position: vec2Schema,
        heading: finiteNum,
        count: z.number().int().min(1).max(20).optional(),
        spacing: posNum.optional(),
        radius: posNum.optional(),
        lift: finiteNum.optional(),
      }),
    ),
    exclude: z.array(spawnExclusionSchema).optional(),
  }),
  parcelSpawns: z.object({
    mode: mergeModeSchema,
    manual: z.array(
      z.object({
        editorId: z.string().min(1),
        position: vec2Schema,
        label: z.string().optional(),
      }),
    ),
    exclude: z.array(spawnExclusionSchema).optional(),
  }),
  eventSpawns: z.object({
    mode: mergeModeSchema,
    manual: z.array(
      z.object({
        editorId: z.string().min(1),
        kind: cityEventKindSchema,
        position: vec2Schema,
        heading: finiteNum,
        length: posNum,
        roadWidth: posNum,
        street: z.string().optional(),
      }),
    ),
    exclude: z.array(spawnExclusionSchema).optional(),
  }),
});

export function formatCityEdits(edits: CityEdits): string {
  return `${JSON.stringify(edits, null, 2)}\n`;
}

export function bridgeFromEditor(bridge: EditorBridge): Road {
  return {
    kind: bridge.kind,
    width: bridge.width,
    bridge: true,
    editorId: bridge.editorId,
    points: bridge.points,
    ...(bridge.parapets === false ? { parapets: false as const } : {}),
    ...(bridge.cantilever ? { cantilever: bridge.cantilever } : {}),
    ...(bridge.cantileverHeight !== undefined ? { cantileverHeight: bridge.cantileverHeight } : {}),
    ...(bridge.name ? { name: bridge.name } : {}),
  };
}

export function bridgeMidpoint(points: readonly Vec2[]): Vec2 {
  if (points.length === 0) return [0, 0];
  if (points.length === 1) return points[0]!;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  const target = total / 2;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (walked + len >= target && len > 0) {
      const t = (target - walked) / len;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    walked += len;
  }
  return points[Math.floor(points.length / 2)]!;
}

function sameProp(a: Prop, b: Prop): boolean {
  return (
    a.kind === b.kind &&
    Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1]) <= 0.25
  );
}

function sameBridge(a: Road, b: Road): boolean {
  return (
    a.bridge === b.bridge &&
    a.points.length === b.points.length &&
    a.points.every(
      (pt, index) => Math.hypot(pt[0] - b.points[index]![0], pt[1] - b.points[index]![1]) <= 0.25,
    )
  );
}

function propMatchesExclusion(prop: Prop, exclusion: PropExclusion): boolean {
  if (exclusion.kind && prop.kind !== exclusion.kind) return false;
  return (
    Math.hypot(
      prop.position[0] - exclusion.position[0],
      prop.position[1] - exclusion.position[1],
    ) <= exclusion.radius
  );
}

function bridgeMatchesExclusion(road: Road, exclusion: BridgeExclusion): boolean {
  if (!road.bridge) return false;
  const mid = bridgeMidpoint(road.points);
  if (
    Math.hypot(mid[0] - exclusion.position[0], mid[1] - exclusion.position[1]) <= exclusion.radius
  ) {
    return true;
  }
  return road.points.some(
    ([x, y]) =>
      Math.hypot(x - exclusion.position[0], y - exclusion.position[1]) <= exclusion.radius,
  );
}

function stripEditorOverrides(city: CityData): CityData {
  const rest = { ...city };
  delete rest.podium;
  delete rest.streetProps;
  delete rest.orbSpawns;
  delete rest.coinSpawns;
  delete rest.parcelSpawns;
  delete rest.eventSpawns;
  return rest;
}

export function applyCityEdits(
  city: CityData,
  edits: CityEdits,
  previousEdits?: CityEdits,
): CityData {
  const baseProps: Prop[] = city.props.filter((prop) => !prop.editorId);
  const baseRoads: Road[] = city.roads.filter((road) => !road.editorId);

  if (previousEdits) {
    const activePropExclusions = new Set(edits.excludeProps.map((entry) => entry.id));
    for (const prev of previousEdits.excludeProps) {
      if (
        prev.original &&
        !activePropExclusions.has(prev.id) &&
        !baseProps.some((existing) => sameProp(existing, prev.original!))
      ) {
        baseProps.push(prev.original);
      }
    }
    const activeBridgeExclusions = new Set(edits.excludeBridges.map((entry) => entry.id));
    for (const prev of previousEdits.excludeBridges) {
      if (
        prev.original &&
        !activeBridgeExclusions.has(prev.id) &&
        !baseRoads.some((existing) => sameBridge(existing, prev.original!))
      ) {
        baseRoads.push(prev.original);
      }
    }
  }

  const filteredProps = baseProps.filter(
    (prop) => !edits.excludeProps.some((exclusion) => propMatchesExclusion(prop, exclusion)),
  );
  const filteredRoads = baseRoads.filter(
    (road) => !edits.excludeBridges.some((exclusion) => bridgeMatchesExclusion(road, exclusion)),
  );

  const props: Prop[] = [...filteredProps, ...edits.addProps];
  const roads: Road[] = [...filteredRoads, ...edits.addBridges.map(bridgeFromEditor)];

  const result: CityData = {
    ...stripEditorOverrides(city),
    props,
    roads,
  };

  if (edits.podium) {
    result.podium = edits.podium;
  }
  if (edits.streetProps.add.length > 0 || edits.streetProps.exclude.length > 0) {
    const streetProps: CityStreetPropOverrides = {};
    if (edits.streetProps.add.length > 0) streetProps.add = edits.streetProps.add;
    if (edits.streetProps.exclude.length > 0) streetProps.exclude = edits.streetProps.exclude;
    result.streetProps = streetProps;
  }
  if (edits.orbSpawns.length > 0) {
    result.orbSpawns = edits.orbSpawns;
  }
  if (
    edits.coinSpawns.mode === "manual" ||
    edits.coinSpawns.manual.length > 0 ||
    (edits.coinSpawns.exclude?.length ?? 0) > 0
  ) {
    result.coinSpawns = {
      mode: edits.coinSpawns.mode,
      manual: edits.coinSpawns.manual,
      ...(edits.coinSpawns.exclude && edits.coinSpawns.exclude.length > 0
        ? { exclude: edits.coinSpawns.exclude }
        : {}),
    };
  }
  if (
    edits.parcelSpawns.mode === "manual" ||
    edits.parcelSpawns.manual.length > 0 ||
    (edits.parcelSpawns.exclude?.length ?? 0) > 0
  ) {
    result.parcelSpawns = {
      mode: edits.parcelSpawns.mode,
      manual: edits.parcelSpawns.manual,
      ...(edits.parcelSpawns.exclude && edits.parcelSpawns.exclude.length > 0
        ? { exclude: edits.parcelSpawns.exclude }
        : {}),
    };
  }
  if (
    edits.eventSpawns.mode === "manual" ||
    edits.eventSpawns.manual.length > 0 ||
    (edits.eventSpawns.exclude?.length ?? 0) > 0
  ) {
    result.eventSpawns = {
      mode: edits.eventSpawns.mode,
      manual: edits.eventSpawns.manual,
      ...(edits.eventSpawns.exclude && edits.eventSpawns.exclude.length > 0
        ? { exclude: edits.eventSpawns.exclude }
        : {}),
    };
  }

  return result;
}

export function resolveParcelSpots(
  city: Pick<CityData, "spawnPoints"> & Partial<Pick<CityData, "parcelSpawns">>,
): Vec2[] {
  const cfg = city.parcelSpawns;
  if (!cfg) return [...city.spawnPoints];
  const manual = cfg.manual.map((entry) => entry.position);
  if (cfg.mode === "manual" && manual.length > 0) {
    return manual;
  }
  const excludes = cfg.exclude ?? [];
  const kept =
    excludes.length === 0
      ? city.spawnPoints
      : city.spawnPoints.filter(
          ([x, y]) =>
            !excludes.some(
              ({ position, radius }) => Math.hypot(x - position[0], y - position[1]) <= radius,
            ),
        );
  return [...kept, ...manual];
}

export function isStreetPropExcluded(
  prop: { kind: ScatterKind; position: Vec2 },
  excludes: readonly PropExclusionZone[],
): boolean {
  return excludes.some(
    (zone) =>
      (!zone.kinds?.length || zone.kinds.includes(prop.kind)) &&
      Math.hypot(prop.position[0] - zone.position[0], prop.position[1] - zone.position[1]) <=
        zone.radius,
  );
}

export type EditorProp = (RampProp | SmashableProp | BlockadeProp) & { editorId: string };
