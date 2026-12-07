import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  MathUtils,
  RingGeometry,
  SkinnedMesh,
  Sphere,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { HAIR_COLORS, SKIN_TONES, mulberry32, type CustomerColor } from "@taxiworld/shared";
import type { ZoneColours } from "../instanceLayer.ts";
import { CROWD_FACES } from "./crowdFaces.ts";
import { RIG_BONES } from "./crowdRig.ts";
import { CROWD_FIGURES, modelExtras, modelNode } from "./library.ts";

export const CUSTOMER_HEX: Record<CustomerColor, string> = {
  red: "#ff3b30",
  orange: "#ff9500",
  yellow: "#ffd60a",
  lime: "#a3e635",
  green: "#22c55e",
};

export const TOP_HEX = [
  "#c97b63",
  "#7fa3c7",
  "#d9a5b3",
  "#8fb996",
  "#e3c770",
  "#9d8cc2",
  "#b5544f",
  "#ece7dc",
  "#5f9ea0",
  "#4f5d75",
  "#d98e4a",
] as const;

export const BOTTOM_HEX = [
  "#2d3e66",
  "#3f6fb5",
  "#2b2d33",
  "#6f7680",
  "#b9a27c",
  "#556b2f",
  "#7a5c3e",
  "#e8e2d4",
  "#8a2f3a",
] as const;

export const NATURAL_HAIR = HAIR_COLORS.slice(0, 8);
export const PEDESTRIAN_VARIANTS = CROWD_FIGURES.length;
const OWN_SHARE = 0.5;

export type OwnColours = Partial<Record<keyof ZoneColours, string>>;
export const ZONE = { skin: 0, hair: 1, top: 2, bottom: 3, detail: 4 } as const;
export const PACK_MATERIAL = "pack";
const STAND_IN = { depth: 0.3, height: 1.75, width: 0.5 } as const;
const REACH = new Sphere(new Vector3(0, 1.1, 0), 2.2);
const WELD = 1e-4;
const LEG = /^(thigh|shin|foot)_([lr])$/;
const HANG = { above: 0.2, from: 0.2, full: 0.5, spread: 3, seat: 0.5 } as const;
const FACE_SEED = 0x51ed27;
const FACIAL_HAIR_SHARE = 0.45;
const FACE_ASPECT = 1.1;
const FACE_MASK = { none: 0, skin: 0.5, face: 1 } as const;
const FACE_FIT = {
  step: 0.002,
  standoff: 0.03,
  widest: 0.2,
  narrowest: 0.02,
  eyeRise: 0.6,
  eyeRises: Array.from({ length: 21 }, (_, k) => 0.4 + k * 0.02),
  rim: 0.01,
  lift: 40,
  painted: { across: 1, below: 0.25 },
  column: Math.cos((60 * Math.PI) / 180),
  cheek: Math.cos((50 * Math.PI) / 180),
  eye: Math.cos((35 * Math.PI) / 180),
  eyeOffsets: [0.34, 0.38, 0.42],
} as const;

const colour = new Color();
const people = new Map<number, ZoneColours>();
const faces = new Map<number, number>();
const cachedFigures = new WeakMap<Object3D, BufferGeometry>();

export function packedColour(hex: string): number {
  return colour.set(hex).getHex();
}

const SKINS = SKIN_TONES.map(packedColour);
const HAIRS = NATURAL_HAIR.map(packedColour);
const TOPS = TOP_HEX.map(packedColour);
const BOTTOMS = BOTTOM_HEX.map(packedColour);
const SKIN_CONTRAST = 60;
const OUTFIT_CONTRAST = 30;

function picked(palette: readonly number[], random: () => number): number {
  return palette[Math.floor(random() * palette.length)]!;
}

function apart(a: number, b: number): number {
  return Math.hypot(
    ((a >> 16) & 255) - ((b >> 16) & 255),
    ((a >> 8) & 255) - ((b >> 8) & 255),
    (a & 255) - (b & 255),
  );
}

export function dressedPerson(look: number, own: OwnColours | undefined): ZoneColours {
  const random = mulberry32(look);
  const skin = picked(SKINS, random);
  const hair = picked(HAIRS, random);
  const clothes = (colour: number) => apart(colour, skin) > SKIN_CONTRAST;
  const top = picked(TOPS.filter(clothes), random);
  const bottom = picked(
    BOTTOMS.filter((colour) => clothes(colour) && apart(colour, top) > OUTFIT_CONTRAST),
    random,
  );
  const person = { skin, hair, top, bottom };
  if (!own || random() >= OWN_SHARE) return person;
  for (const zone of ["skin", "hair", "top", "bottom"] as const) {
    if (own[zone]) person[zone] = packedColour(own[zone]);
  }
  return person;
}

export function personColours(variant: number, look: number): ZoneColours {
  const figure = variant % PEDESTRIAN_VARIANTS;
  const key = look * PEDESTRIAN_VARIANTS + figure;
  let person = people.get(key);
  if (!person) {
    person = dressedPerson(look, modelExtras(CROWD_FIGURES[figure]!)?.zones as OwnColours);
    people.set(key, person);
  }
  return person;
}

export function crowdFace(variant: number, look: number): number {
  const figure = variant % PEDESTRIAN_VARIANTS;
  const key = look * PEDESTRIAN_VARIANTS + figure;
  let face = faces.get(key);
  if (face === undefined) {
    const random = mulberry32(look + FACE_SEED);
    const pick = Math.floor(random() * CROWD_FACES.faces);
    const male = CROWD_FIGURES[figure]!.endsWith("_man");
    const hair =
      male && random() < FACIAL_HAIR_SHARE ? Math.floor(random() * CROWD_FACES.facialHair) : -1;
    face = pick + CROWD_FACES.faces * (hair + 1);
    faces.set(key, face);
  }
  return face;
}

function zoneOf(material: Material | Material[]): number {
  const name = Array.isArray(material) ? "" : material.name;
  return name in ZONE ? ZONE[name as keyof typeof ZONE] : ZONE.detail;
}

interface Held {
  bone: string;
  weight: number;
}

function strongest(mesh: SkinnedMesh, vertex: number): [Held, Held] {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const held = [0, 1, 2, 3]
    .map((k) => ({
      bone: mesh.skeleton.bones[skinIndex!.getComponent(vertex, k)]?.name ?? "",
      weight: skinWeight!.getComponent(vertex, k),
    }))
    .sort((a, b) => b.weight - a.weight);
  const [first, second] = [held[0]!, held[1]!];
  const total = first.weight + second.weight || 1;
  return [
    { bone: first.bone, weight: first.weight / total },
    { bone: second.weight > 0 ? second.bone : first.bone, weight: second.weight / total },
  ];
}

function legOf(corners: readonly [Held, Held][]): { side: string; lower: boolean } | undefined {
  const weights = new Map<string, number>();
  for (const held of corners) {
    for (const { bone, weight } of held) weights.set(bone, (weights.get(bone) ?? 0) + weight);
  }
  let best = "";
  for (const [bone, weight] of weights) if (weight > (weights.get(best) ?? 0)) best = bone;
  const leg = LEG.exec(best);
  return leg ? { side: leg[2]!, lower: leg[1] !== "thigh" } : undefined;
}

interface LegTriangle {
  corners: number[];
  zone: number;
  side: string;
  lower: boolean;
}

interface Patch {
  twoSided: (index: number) => boolean;
  grounded: (index: number) => boolean;
}

function patches(legs: readonly LegTriangle[], edgeKeys: (leg: LegTriangle) => string[]): Patch {
  const group = legs.map((_, index) => index);
  const find = (index: number): number => {
    let top = index;
    while (group[top] !== top) top = group[top]!;
    group[index] = top;
    return top;
  };
  const byEdge = new Map<string, number>();
  legs.forEach((leg, index) => {
    for (const edge of edgeKeys(leg)) {
      const neighbour = byEdge.get(edge);
      if (neighbour === undefined) byEdge.set(edge, index);
      else group[find(index)] = find(neighbour);
    }
  });
  const sides = new Map<number, Set<string>>();
  const grounded = new Set<number>();
  legs.forEach(({ side, lower }, index) => {
    const top = find(index);
    sides.set(top, (sides.get(top) ?? new Set()).add(side));
    if (lower) grounded.add(top);
  });
  return {
    twoSided: (index) => sides.get(find(index))!.size > 1,
    grounded: (index) => grounded.has(find(index)),
  };
}

function weldKey(positions: readonly number[], vertex: number): string {
  return [0, 1, 2].map((k) => Math.round(positions[vertex * 3 + k]! / WELD)).join(",");
}

function bridgeVertices(
  positions: readonly number[],
  indices: readonly number[],
  zones: readonly number[],
  held: readonly [Held, Held][],
): Set<number> {
  const welded = (vertex: number) => weldKey(positions, vertex);
  const legs: LegTriangle[] = [];
  for (let first = 0; first < indices.length; first += 3) {
    const corners = indices.slice(first, first + 3);
    const leg = legOf(corners.map((vertex) => held[vertex]!));
    if (leg) legs.push({ corners, zone: zones[corners[0]!]!, ...leg });
  }
  const edges = ({ corners }: LegTriangle) => {
    const keys = corners.map(welded);
    return keys.map((key, k) => [key, keys[(k + 1) % 3]!].sort().join("|"));
  };
  const whole = patches(legs, edges);
  const garment = patches(legs, (leg) => edges(leg).map((edge) => `${leg.zone}:${edge}`));
  const bridges = new Set<number>();
  legs.forEach(({ corners }, index) => {
    const hangs = whole.twoSided(index)
      ? garment.twoSided(index) || !garment.grounded(index)
      : !whole.grounded(index);
    if (hangs) for (const c of corners) bridges.add(c);
  });
  return bridges;
}

interface Hips {
  height: number;
  thigh: number;
  left: number;
  right: number;
}

function hipsOf(root: Object3D): Hips | undefined {
  const at = (name: string) => {
    const bone = root.getObjectByName(name);
    return bone && root.worldToLocal(bone.getWorldPosition(new Vector3()));
  };
  const [left, right, knee] = [at("thigh_l"), at("thigh_r"), at("shin_l")];
  if (!left || !right || !knee) return undefined;
  return { height: left.y, thigh: left.y - knee.y, left: left.z, right: right.z };
}

function hang(hips: Hips, y: number): number {
  const below = (hips.height - y) / hips.thigh;
  return MathUtils.clamp((below - HANG.from) / (HANG.full - HANG.from), 0, 1);
}

function skirtSkins(
  positions: readonly number[],
  zones: readonly number[],
  own: readonly number[][],
  bridges: ReadonlySet<number>,
  hips: Hips,
  column: (bone: string) => number,
): number[][] {
  const welded = (vertex: number) => weldKey(positions, vertex);
  const garments = new Set([...bridges].map((vertex) => zones[vertex]!));
  garments.delete(ZONE.skin);
  const hanging = new Set([...bridges].map(welded));
  zones.forEach((zone, vertex) => {
    if (garments.has(zone) && positions[vertex * 3 + 1]! < hips.height + HANG.above * hips.thigh) {
      hanging.add(welded(vertex));
    }
  });
  const first = new Map<string, number[]>();
  return own.map((skin, vertex) => {
    const key = welded(vertex);
    const y = positions[vertex * 3 + 1]!;
    if (!first.has(key)) {
      if (!hanging.has(key)) first.set(key, skin);
      else if (y >= hips.height + HANG.above * hips.thigh) {
        first.set(key, [column("hips"), column("hips"), 1, 0]);
      } else if (y >= hips.height) {
        const side = positions[vertex * 3 + 2]! < 0 ? "thigh_l" : "thigh_r";
        first.set(key, [column("hips"), column(side), 1 - HANG.seat, HANG.seat]);
      } else {
        const lateral = MathUtils.smoothstep(
          positions[vertex * 3 + 2]!,
          hips.left * HANG.spread,
          hips.right * HANG.spread,
        );
        const right = 0.5 + hang(hips, y) * (lateral - 0.5);
        first.set(
          key,
          right > 0.5
            ? [column("thigh_r"), column("thigh_l"), right, 1 - right]
            : [column("thigh_l"), column("thigh_r"), 1 - right, right],
        );
      }
    }
    return first.get(key)!;
  });
}

interface HeadTriangle {
  first: number;
  corners: number[];
  centroid: Vector3;
  bounds: Box3;
  zone: number;
  facing: number;
  standoff: boolean;
}

interface FaceRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function depthAt(positions: readonly number[], corners: readonly number[], z: number, y: number) {
  const [a, b, c] = corners.map((vertex) => vertex * 3) as [number, number, number];
  const az = positions[a + 2]!;
  const ay = positions[a + 1]!;
  const bz = positions[b + 2]! - az;
  const by = positions[b + 1]! - ay;
  const cz = positions[c + 2]! - az;
  const cy = positions[c + 1]! - ay;
  const area = bz * cy - cz * by;
  if (Math.abs(area) < 1e-12) return undefined;
  const s = ((z - az) * cy - cz * (y - ay)) / area;
  const t = (bz * (y - ay) - (z - az) * by) / area;
  if (s < -1e-9 || t < -1e-9 || s + t > 1 + 1e-9) return undefined;
  return positions[a]! + s * (positions[b]! - positions[a]!) + t * (positions[c]! - positions[a]!);
}

function headTriangles(
  positions: readonly number[],
  indices: readonly number[],
  zones: readonly number[],
  held: readonly [Held, Held][],
): HeadTriangle[] {
  const at = (vertex: number) => new Vector3().fromArray(positions, vertex * 3);
  const triangles: { first: number; corners: number[] }[] = [];
  for (let first = 0; first < indices.length; first += 3) {
    const corners = indices.slice(first, first + 3);
    if (corners.every((vertex) => held[vertex]![0].bone === "head")) {
      triangles.push({ first, corners });
    }
  }
  const middle = new Box3()
    .setFromPoints(triangles.flatMap(({ corners }) => corners.map(at)))
    .getCenter(new Vector3());
  const head: HeadTriangle[] = [];
  for (const { first, corners } of triangles) {
    const [a, b, c] = corners.map(at) as [Vector3, Vector3, Vector3];
    const centroid = a.clone().add(b).add(c).divideScalar(3);
    const normal = b.sub(a).cross(c.sub(a));
    if (normal.lengthSq() === 0) continue;
    const outward = Math.sign(normal.dot(centroid.clone().sub(middle))) || 1;
    head.push({
      first,
      corners,
      centroid,
      bounds: new Box3().setFromPoints(corners.map(at)),
      zone: zones[corners[0]!]!,
      facing: normal.normalize().x * outward,
      standoff: false,
    });
  }
  for (const mark of head.filter(({ zone }) => zone === ZONE.detail)) {
    const { x, y, z } = mark.centroid;
    mark.standoff = head.some(({ corners, zone }) => {
      if (zone === ZONE.detail) return false;
      const depth = depthAt(positions, corners, z, y);
      return depth !== undefined && depth < x - FACE_FIT.step && depth > x - FACE_FIT.standoff;
    });
  }
  return head;
}

function faceRect(
  positions: readonly number[],
  head: readonly HeadTriangle[],
  centre: number,
): FaceRect | undefined {
  const bare = head.filter(({ standoff }) => !standoff);
  const surface = (within: readonly HeadTriangle[], z: number, y: number) => {
    let best: HeadTriangle | undefined;
    let front = -Infinity;
    for (const triangle of within) {
      const { min, max } = triangle.bounds;
      if (z < min.z || z > max.z || y < min.y || y > max.y) continue;
      const depth = depthAt(positions, triangle.corners, z, y);
      if (depth !== undefined && depth > front) [best, front] = [triangle, depth];
    }
    return best;
  };
  const facing = (hit: HeadTriangle | undefined, least: number) =>
    hit !== undefined &&
    (hit.zone === ZONE.skin || hit.zone === ZONE.detail) &&
    hit.facing >= least;
  const ys = head.map(({ centroid }) => centroid.y);
  const rows: number[] = [];
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += FACE_FIT.step) {
    if (facing(surface(head, centre, y), FACE_FIT.column)) rows.push(y);
  }
  if (rows.length === 0) return undefined;
  const chin = rows[0]!;
  const span = rows.at(-1)! - chin;
  const eyewear = head
    .filter(({ standoff, facing: towards }) => standoff && towards >= FACE_FIT.cheek)
    .map(({ centroid }) => centroid.y)
    .filter((y) => y >= chin && y <= chin + span);
  const behindEyewear = (eyes: number) =>
    eyewear.length === 0 ||
    (eyes >= Math.min(...eyewear) - FACE_FIT.rim && eyes <= Math.max(...eyewear) + FACE_FIT.rim);
  const cheeks = eyewear.length === 0 ? undefined : Math.min(...eyewear) - FACE_FIT.rim;
  const samples = Array.from(
    { length: Math.round(FACE_FIT.widest / FACE_FIT.step) + 1 },
    (_, k) => k,
  );
  let best: { eyes: number; half: number; score: number } | undefined;
  for (const rise of FACE_FIT.eyeRises) {
    const eyes = chin + rise * span;
    if (!behindEyewear(eyes)) continue;
    const sides = [-1, 1].map((side) => {
      const at = (k: number) => centre + side * k * FACE_FIT.step;
      let reach = 0;
      for (const k of samples) {
        const hit = surface(bare, at(k), cheeks ?? eyes);
        if (hit === undefined || hit.zone === ZONE.hair) break;
        if (facing(hit, FACE_FIT.cheek)) reach = k;
      }
      return { reach, eye: (k: number) => facing(surface(head, at(k), eyes), FACE_FIT.eye) };
    });
    let half = Math.min(...sides.map(({ reach }) => reach));
    const onFront = (offset: number) => sides.every(({ eye }) => eye(Math.round(offset * half)));
    while (half > 0 && !FACE_FIT.eyeOffsets.every(onFront)) half--;
    const score = half - FACE_FIT.lift * Math.abs(rise - FACE_FIT.eyeRise);
    if (!best || score > best.score) best = { eyes, half, score };
  }
  const half = (best?.half ?? 0) * FACE_FIT.step;
  if (!best || half < FACE_FIT.narrowest) return undefined;
  const width = 2 * half;
  const tall = width * FACE_ASPECT;
  return { left: centre + half, top: best.eyes + CROWD_FACES.eyeLine * tall, width, height: tall };
}

function faceMap(
  positions: readonly number[],
  indices: number[],
  zones: readonly number[],
  held: readonly [Held, Held][],
  centre: number | undefined,
  copy: (vertex: number) => number,
): number[] {
  const head = centre === undefined ? [] : headTriangles(positions, indices, zones, held);
  const rect = centre === undefined ? undefined : faceRect(positions, head, centre);
  if (!rect) return new Array<number>(zones.length * 3).fill(0);
  const uv = (vertex: number) => [
    (rect.left - positions[vertex * 3 + 2]!) / rect.width,
    (rect.top - positions[vertex * 3 + 1]!) / rect.height,
  ];
  const inside = (vertex: number) => uv(vertex).every((at) => at >= 0 && at <= 1);
  const near = ({ y, z }: Vector3) =>
    Math.abs((rect.left - z) / rect.width - 0.5) <= FACE_FIT.painted.across &&
    (rect.top - y) / rect.height >= FACE_FIT.painted.below;
  const masks = new Map<number, number>();
  for (const { first, corners, centroid, zone, facing, standoff } of head) {
    const painted = zone === ZONE.detail && !standoff && facing > 0 && near(centroid);
    if (zone !== ZONE.skin && !painted) continue;
    const front = facing >= FACE_FIT.cheek && (zone === ZONE.skin || corners.every(inside));
    masks.set(first, front ? FACE_MASK.face : FACE_MASK.skin);
  }
  const mask = new Map<number, number>();
  for (let first = 0; first < indices.length; first += 3) {
    const level = masks.get(first) ?? FACE_MASK.none;
    for (let k = first; k < first + 3; k++) {
      const claimed = mask.get(indices[k]!);
      if (claimed !== undefined && claimed !== level) indices[k] = copy(indices[k]!);
      mask.set(indices[k]!, level);
    }
  }
  return Array.from({ length: zones.length }, (_, vertex) => [
    ...uv(vertex),
    mask.get(vertex) ?? FACE_MASK.none,
  ]).flat();
}

function figureAttributes(
  positions: number[],
  uvs: number[],
  zones: number[],
  skins: number[],
  indices: number[],
  faces: number[] = new Array<number>(zones.length * 3).fill(0),
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("zone", new BufferAttribute(new Float32Array(zones), 1));
  geometry.setAttribute("skin", new BufferAttribute(new Float32Array(skins), 4));
  geometry.setAttribute("faceMap", new BufferAttribute(new Float32Array(faces), 3));
  geometry.setIndex(indices);
  geometry.boundingSphere = REACH.clone();
  return geometry;
}

export function skinnedFigure(root: Object3D, figure: number): BufferGeometry {
  root.updateWorldMatrix(true, true);
  const positions: number[] = [];
  const uvs: number[] = [];
  const zones: number[] = [];
  const held: [Held, Held][] = [];
  const indices: number[] = [];
  const point = new Vector3();
  let authored = false;
  root.traverse((object) => {
    if (!(object instanceof SkinnedMesh)) return;
    const { index, attributes } = object.geometry as BufferGeometry;
    const zone = zoneOf(object.material);
    authored ||= !Array.isArray(object.material) && object.material.name === PACK_MATERIAL;
    const first = positions.length / 3;
    const count = attributes.position!.count;
    for (let vertex = 0; vertex < count; vertex++) {
      root.worldToLocal(object.localToWorld(object.getVertexPosition(vertex, point)));
      positions.push(point.x, point.y, point.z);
      uvs.push(attributes.uv!.getX(vertex), attributes.uv!.getY(vertex));
      zones.push(zone);
      held.push(strongest(object, vertex));
    }
    const corners = index ? index.count : count;
    for (let corner = 0; corner < corners; corner++) {
      indices.push(first + (index ? index.getX(corner) : corner));
    }
  });
  const column = (bone: string) => figure * RIG_BONES.length + Math.max(0, RIG_BONES.indexOf(bone));
  if (authored) {
    const skins = held.flatMap(([first, second]) => [
      column(first.bone),
      column(second.bone),
      first.weight,
      second.weight,
    ]);
    return figureAttributes(positions, uvs, zones, skins, indices);
  }
  const bridges = bridgeVertices(positions, indices, zones, held);
  const own = held.map(([first, second], vertex) =>
    bridges.has(vertex)
      ? [column("thigh_l"), column("thigh_r"), 0.5, 0.5]
      : [column(first.bone), column(second.bone), first.weight, second.weight],
  );
  const hips = hipsOf(root);
  const skirted = hips && [...bridges].some((vertex) => hang(hips, positions[vertex * 3 + 1]!) > 0);
  const skins = (skirted ? skirtSkins(positions, zones, own, bridges, hips, column) : own).flat();
  const copy = (vertex: number) => {
    positions.push(...positions.slice(vertex * 3, vertex * 3 + 3));
    uvs.push(...uvs.slice(vertex * 2, vertex * 2 + 2));
    zones.push(zones[vertex]!);
    skins.push(...skins.slice(vertex * 4, vertex * 4 + 4));
    return zones.length - 1;
  };
  const head = root.getObjectByName("head");
  const centre = head && root.worldToLocal(head.getWorldPosition(point)).z;
  const faces = faceMap(positions, indices, zones, held, centre, copy);
  return figureAttributes(positions, uvs, zones, skins, indices, faces);
}

function standIn(figure: number): BufferGeometry {
  const { depth, height, width } = STAND_IN;
  const box = new BoxGeometry(depth, height, width).translate(0, height / 2, 0);
  const count = box.getAttribute("position").count;
  const column = figure * RIG_BONES.length;
  const geometry = figureAttributes(
    Array.from(box.getAttribute("position").array),
    Array.from(box.getAttribute("uv").array),
    new Array<number>(count).fill(ZONE.top),
    Array.from({ length: count }, () => [column, column, 1, 0]).flat(),
    Array.from(box.getIndex()!.array),
  );
  box.dispose();
  return geometry;
}

export function figureGeometry(variant: number, detail: "near" | "far" = "near"): BufferGeometry {
  const figure = variant % PEDESTRIAN_VARIANTS;
  const name = CROWD_FIGURES[figure]!;
  const file = detail === "far" ? (`${name}_far` as const) : name;
  const root = modelNode(file, file);
  if (!root) return standIn(figure);
  let proto = cachedFigures.get(root);
  if (!proto) {
    proto = skinnedFigure(root, figure);
    cachedFigures.set(root, proto);
  }
  return proto.clone();
}

export function warmFigureGeometries(): void {
  for (let variant = 0; variant < PEDESTRIAN_VARIANTS; variant++) {
    const name = CROWD_FIGURES[variant]!;
    for (const file of [name, `${name}_far`] as const) {
      const root = modelNode(file, file);
      if (root && !cachedFigures.has(root)) {
        cachedFigures.set(root, skinnedFigure(root, variant));
      }
    }
  }
}

export function customerRingGeometry(): BufferGeometry {
  const ring = new RingGeometry(2.2, 2.8, 32);
  ring.rotateX(-Math.PI / 2);
  return ring;
}
