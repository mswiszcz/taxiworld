import {
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  blockadeSpan,
  isBlockade,
  isShutEvent,
  type BlockadeProp,
  type CityEvent,
  type Prop,
  type Vec2,
} from "@taxiworld/shared";
import { withVertexAo } from "./vertexAo.ts";

export const CLOSURE_MODELS = [
  "road_barrier",
  "traffic_cone",
  "road_closed_sign",
  "hoarding_panel",
] as const;

export type ClosureModel = (typeof CLOSURE_MODELS)[number];

export interface ClosurePlacement {
  model: ClosureModel;
  position: Vec2;
  heading: number;
  stretch: number;
}

export const BARRIER_LENGTH = 2;
export const PANEL_LENGTH = 2.4;
export const CONE_SETBACK = 2.4;
export const CONE_SPACING = 2.6;
export const SIGN_SETBACK = 1.1;
const CHUNK_SIZE = 256;
const SPANS: Partial<Record<ClosureModel, number>> = {
  road_barrier: BARRIER_LENGTH,
  hoarding_panel: PANEL_LENGTH,
};
const UP = new Vector3(0, 1, 0);

export function closureMaterial(): MeshStandardMaterial {
  return withVertexAo(
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, flatShading: true }),
  );
}

export function atlasMaterial(map: Texture): MeshStandardMaterial {
  return withVertexAo(new MeshStandardMaterial({ map, roughness: 0.7, flatShading: true }));
}

const along = (a: Vec2, b: Vec2, t: number, out = 0, heading = 0): Vec2 => [
  a[0] + (b[0] - a[0]) * t + Math.cos(heading) * out,
  a[1] + (b[1] - a[1]) * t + Math.sin(heading) * out,
];

export function blockadeLayout(blockade: BlockadeProp): ClosurePlacement[] {
  const { heading, width } = blockade;
  const [a, b] = blockadeSpan(blockade);
  const barriers = Math.max(1, Math.round(width / BARRIER_LENGTH));
  const placements: ClosurePlacement[] = [];
  for (let k = 0; k < barriers; k++) {
    placements.push({
      model: "road_barrier",
      position: along(a, b, (k + 0.5) / barriers),
      heading,
      stretch: width / barriers / BARRIER_LENGTH,
    });
  }
  const cones = Math.max(2, Math.floor(width / CONE_SPACING));
  for (let k = 0; k < cones; k++) {
    const stagger = k % 2 === 0 ? 0 : 0.6;
    placements.push({
      model: "traffic_cone",
      position: along(a, b, (k + 0.5) / cones, CONE_SETBACK + stagger, heading),
      heading,
      stretch: 1,
    });
  }
  placements.push({
    model: "road_closed_sign",
    position: along(a, b, 0.5, SIGN_SETBACK, heading),
    heading,
    stretch: 1,
  });
  return placements;
}

export function outwardEnds({ ends: [first, last] }: CityEvent): [BlockadeProp, BlockadeProp] {
  return [{ ...first, heading: first.heading + Math.PI }, last];
}

const blockadeKey = ({ position: [x, y], heading, width }: BlockadeProp): string =>
  [x, y, heading, width].join(",");

export function cityClosures(
  props: readonly Prop[],
  events: readonly CityEvent[],
  perimeter: readonly Vec2[][],
): ClosurePlacement[] {
  const shut = events.filter(isShutEvent);
  const eventEnds = new Set(shut.flatMap((event) => event.ends.map(blockadeKey)));
  return [
    ...props
      .filter(isBlockade)
      .filter((blockade) => !eventEnds.has(blockadeKey(blockade)))
      .flatMap(blockadeLayout),
    ...shut.flatMap(outwardEnds).flatMap(blockadeLayout),
    ...hoardingLayout(perimeter),
  ];
}

export function hoardingLayout(lines: readonly Vec2[][]): ClosurePlacement[] {
  const placements: ClosurePlacement[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length === 0) continue;
      const panels = Math.max(1, Math.round(length / PANEL_LENGTH));
      const heading = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
      for (let k = 0; k < panels; k++) {
        placements.push({
          model: "hoarding_panel",
          position: along(a, b, (k + 0.5) / panels),
          heading,
          stretch: length / panels / PANEL_LENGTH,
        });
      }
    }
  }
  return placements;
}

export function slopeAcross(
  { model, position, heading, stretch }: ClosurePlacement,
  groundAt: (x: number, y: number) => number,
): number {
  const span = SPANS[model];
  if (!span) return 0;
  const half = (span * stretch) / 2;
  const lx = -Math.sin(heading) * half;
  const ly = Math.cos(heading) * half;
  const [x, y] = position;
  return (groundAt(x + lx, y + ly) - groundAt(x - lx, y - ly)) / (2 * half);
}

export function closureChunks(
  placements: readonly ClosurePlacement[],
  models: ReadonlyMap<ClosureModel, BufferGeometry>,
  groundAt: (x: number, y: number) => number,
): BufferGeometry[] {
  const chunks = new Map<string, BufferGeometry[]>();
  const matrix = new Matrix4();
  const shear = new Matrix4();
  const rotation = new Quaternion();
  for (const placement of placements) {
    const { model, position, heading, stretch } = placement;
    const source = models.get(model);
    if (!source) continue;
    const [x, y] = position;
    const geometry = source.clone();
    shear.set(1, 0, 0, 0, 0, 1, -slopeAcross(placement, groundAt), 0, 0, 0, 1, 0, 0, 0, 0, 1);
    geometry.applyMatrix4(
      matrix
        .compose(
          new Vector3(x, groundAt(x, y), -y),
          rotation.setFromAxisAngle(UP, heading),
          new Vector3(1, 1, 1),
        )
        .multiply(shear)
        .multiply(new Matrix4().makeScale(1, 1, stretch)),
    );
    const key = `${Math.floor(x / CHUNK_SIZE)},${Math.floor(y / CHUNK_SIZE)}`;
    const list = chunks.get(key);
    if (list) list.push(geometry);
    else chunks.set(key, [geometry]);
  }
  return [...chunks.values()].flatMap((parts) => {
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!merged) return [];
    merged.computeBoundingSphere();
    return [merged];
  });
}
