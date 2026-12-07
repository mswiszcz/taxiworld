import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  RingGeometry,
  SkinnedMesh,
  Sphere,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { HAIR_COLORS, SKIN_TONES, mulberry32, type CustomerColor } from "@taxiworld/shared";
import type { ZoneColours } from "../instanceLayer.ts";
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
const STAND_IN = { depth: 0.3, height: 1.75, width: 0.5 } as const;
const REACH = new Sphere(new Vector3(0, 1.1, 0), 2.2);
const WELD = 1e-4;
const LEG = /^(thigh|shin|foot)_([lr])$/;

const colour = new Color();
const people = new Map<number, ZoneColours>();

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

function bridgeVertices(
  positions: readonly number[],
  indices: readonly number[],
  held: readonly [Held, Held][],
): Set<number> {
  const welded = (vertex: number) =>
    [0, 1, 2].map((k) => Math.round(positions[vertex * 3 + k]! / WELD)).join(",");
  const legs: { corners: number[]; side: string; lower: boolean }[] = [];
  for (let first = 0; first < indices.length; first += 3) {
    const corners = indices.slice(first, first + 3);
    const leg = legOf(corners.map((vertex) => held[vertex]!));
    if (leg) legs.push({ corners, ...leg });
  }
  const group = legs.map((_, index) => index);
  const find = (index: number): number => {
    let top = index;
    while (group[top] !== top) top = group[top]!;
    group[index] = top;
    return top;
  };
  const byEdge = new Map<string, number>();
  legs.forEach(({ corners }, index) => {
    const keys = corners.map(welded);
    keys.forEach((key, k) => {
      const edge = [key, keys[(k + 1) % 3]!].sort().join("|");
      const neighbour = byEdge.get(edge);
      if (neighbour === undefined) byEdge.set(edge, index);
      else group[find(index)] = find(neighbour);
    });
  });
  const sides = new Map<number, Set<string>>();
  const grounded = new Set<number>();
  legs.forEach(({ side, lower }, index) => {
    const top = find(index);
    sides.set(top, (sides.get(top) ?? new Set()).add(side));
    if (lower) grounded.add(top);
  });
  const bridges = new Set<number>();
  legs.forEach(({ corners }, index) => {
    const top = find(index);
    if (sides.get(top)!.size > 1 || !grounded.has(top)) for (const c of corners) bridges.add(c);
  });
  return bridges;
}

function figureAttributes(
  positions: number[],
  uvs: number[],
  zones: number[],
  skins: number[],
  indices: number[],
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("zone", new BufferAttribute(new Float32Array(zones), 1));
  geometry.setAttribute("skin", new BufferAttribute(new Float32Array(skins), 4));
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
  root.traverse((object) => {
    if (!(object instanceof SkinnedMesh)) return;
    const { index, attributes } = object.geometry as BufferGeometry;
    const zone = zoneOf(object.material);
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
  const bridges = bridgeVertices(positions, indices, held);
  const column = (bone: string) => figure * RIG_BONES.length + Math.max(0, RIG_BONES.indexOf(bone));
  const skins = held.flatMap(([first, second], vertex) =>
    bridges.has(vertex)
      ? [column("thigh_l"), column("thigh_r"), 0.5, 0.5]
      : [column(first.bone), column(second.bone), first.weight, second.weight],
  );
  return figureAttributes(positions, uvs, zones, skins, indices);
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
  return root ? skinnedFigure(root, figure) : standIn(figure);
}

export function customerRingGeometry(): BufferGeometry {
  const ring = new RingGeometry(2.2, 2.8, 32);
  ring.rotateX(-Math.PI / 2);
  return ring;
}

export function customerMarkerGeometry(): BufferGeometry {
  const cone = new ConeGeometry(0.45, 0.9, 4);
  cone.rotateX(Math.PI);
  return cone;
}
