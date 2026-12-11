import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  RingGeometry,
  SkinnedMesh,
  Sphere,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  HAIR_COLORS,
  PICKUP_VISUAL_RADIUS,
  SKIN_TONES,
  mulberry32,
  type PassengerKind,
} from "@taxiworld/shared";
import type { ZoneColours } from "../instanceLayer.ts";
import { RIG_BONES } from "./crowdRig.ts";
import {
  CROWD_BODY,
  CROWD_BOTTOMS,
  CROWD_FACES,
  CROWD_HEADWEAR,
  CROWD_PARTS,
  CROWD_TOPS,
  modelNode,
  type CrowdFace,
  type CrowdPart,
} from "./library.ts";

export const PASSENGER_FACE: Record<PassengerKind, CrowdFace> = {
  regular: "ped_face_grin",
  vip: "ped_face_smirk",
  thrill: "ped_face_excited",
  impatient: "ped_face_impatient",
  tourist: "ped_face_surprised",
  group: "ped_face_laugh",
  nervous: "ped_face_surprised",
};

export const PASSENGER_HEX: Record<PassengerKind, string> = {
  regular: "#22c55e",
  impatient: "#ff3b30",
  thrill: "#ff7a1a",
  nervous: "#38bdf8",
  group: "#a855f7",
  tourist: "#14b8a6",
  vip: "#ffd60a",
};

export const TOP_HEX = [
  "#F06449",
  "#3B9AE8",
  "#F06292",
  "#34B872",
  "#F5C73B",
  "#9B6CE8",
  "#E03E42",
  "#F2F4F8",
  "#1FB8B0",
  "#49628A",
  "#FF852B",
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

export const HEADWEAR_HEX = [
  "#E53935",
  "#2563EB",
  "#F5B800",
  "#14B8A6",
  "#F97316",
  "#2B303A",
  "#8B5CF6",
  "#F4F6FA",
] as const;

export const NATURAL_HAIR = HAIR_COLORS.slice(0, 8);
export const PEDESTRIAN_VARIANTS = CROWD_TOPS.length * CROWD_BOTTOMS.length * CROWD_HEADWEAR.length;

export interface PersonColours extends ZoneColours {
  headwear: number;
  face: CrowdFace;
}

export interface CrowdOutfit {
  readonly top: (typeof CROWD_TOPS)[number];
  readonly bottom: (typeof CROWD_BOTTOMS)[number];
  readonly headwear: (typeof CROWD_HEADWEAR)[number];
}

export const ZONE = { skin: 0, hair: 1, top: 2, bottom: 3, detail: 4 } as const;
const STAND_IN = { depth: 0.3, height: 1.74, width: 0.5 } as const;
const REACH = new Sphere(new Vector3(0, 1.1, 0), 2.2);

const colour = new Color();
const people = new Map<number, PersonColours>();
const cachedParts = new WeakMap<Object3D, BufferGeometry>();

export function packedColour(hex: string): number {
  return colour.set(hex).getHex();
}

const SKINS = SKIN_TONES.map(packedColour);
const HAIRS = NATURAL_HAIR.map(packedColour);
const TOPS = TOP_HEX.map(packedColour);
const BOTTOMS = BOTTOM_HEX.map(packedColour);
const HEADWEAR = HEADWEAR_HEX.map(packedColour);
const SKIN_CONTRAST = 60;
const OUTFIT_CONTRAST = 30;

function picked<T>(palette: readonly T[], random: () => number): T {
  return palette[Math.floor(random() * palette.length)]!;
}

function apart(a: number, b: number): number {
  return Math.hypot(
    ((a >> 16) & 255) - ((b >> 16) & 255),
    ((a >> 8) & 255) - ((b >> 8) & 255),
    (a & 255) - (b & 255),
  );
}

export function dressedPerson(look: number): PersonColours {
  const random = mulberry32(look);
  const skin = picked(SKINS, random);
  const hair = picked(HAIRS, random);
  const clothes = (colour: number) => apart(colour, skin) > SKIN_CONTRAST;
  const top = picked(TOPS.filter(clothes), random);
  const bottom = picked(
    BOTTOMS.filter((colour) => clothes(colour) && apart(colour, top) > OUTFIT_CONTRAST),
    random,
  );
  const headwear = picked(HEADWEAR, random);
  const face = picked(CROWD_FACES, random);
  return { skin, hair, top, bottom, headwear, face };
}

export function personColours(variant: number, look: number): PersonColours {
  const figure = ((variant % PEDESTRIAN_VARIANTS) + PEDESTRIAN_VARIANTS) % PEDESTRIAN_VARIANTS;
  const key = look * PEDESTRIAN_VARIANTS + figure;
  let person = people.get(key);
  if (!person) {
    person = dressedPerson(look);
    people.set(key, person);
  }
  return person;
}

export function crowdOutfit(variant: number): CrowdOutfit {
  const index = ((variant % PEDESTRIAN_VARIANTS) + PEDESTRIAN_VARIANTS) % PEDESTRIAN_VARIANTS;
  const top = CROWD_TOPS[index % CROWD_TOPS.length]!;
  const bottom = CROWD_BOTTOMS[Math.floor(index / CROWD_TOPS.length) % CROWD_BOTTOMS.length]!;
  const headwear =
    CROWD_HEADWEAR[
      Math.floor(index / (CROWD_TOPS.length * CROWD_BOTTOMS.length)) % CROWD_HEADWEAR.length
    ]!;
  return { top, bottom, headwear };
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

function figureAttributes(
  positions: number[],
  uvs: number[],
  zones: number[],
  skins: number[],
  ao: number[],
  colors: number[],
  indices: number[],
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("zone", new BufferAttribute(new Float32Array(zones), 1));
  geometry.setAttribute("skin", new BufferAttribute(new Float32Array(skins), 4));
  geometry.setAttribute("ao", new BufferAttribute(new Float32Array(ao), 1));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.boundingSphere = REACH.clone();
  return geometry;
}

export function skinnedFigure(root: Object3D, figure = 0): BufferGeometry {
  root.updateWorldMatrix(true, true);
  const positions: number[] = [];
  const uvs: number[] = [];
  const zones: number[] = [];
  const ao: number[] = [];
  const colors: number[] = [];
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
      ao.push(
        attributes._ao
          ? attributes._ao.getX(vertex)
          : 0.78 + 0.22 * Math.min(1, Math.max(0, point.y / 0.65)),
      );
      if (attributes.color) {
        colors.push(
          attributes.color.getX(vertex),
          attributes.color.getY(vertex),
          attributes.color.getZ(vertex),
        );
      } else {
        colors.push(1, 1, 1);
      }
      held.push(strongest(object, vertex));
    }
    const corners = index ? index.count : count;
    for (let corner = 0; corner < corners; corner++) {
      indices.push(first + (index ? index.getX(corner) : corner));
    }
  });
  const column = (bone: string) => figure * RIG_BONES.length + Math.max(0, RIG_BONES.indexOf(bone));
  const skins = held.flatMap(([first, second]) => [
    column(first.bone),
    column(second.bone),
    first.weight,
    second.weight,
  ]);
  return figureAttributes(positions, uvs, zones, skins, ao, colors, indices);
}

function standIn(figure = 0): BufferGeometry {
  const { depth, height, width } = STAND_IN;
  const box = new BoxGeometry(depth, height, width).translate(0, height / 2, 0);
  const count = box.getAttribute("position").count;
  const column = figure * RIG_BONES.length;
  const geometry = figureAttributes(
    Array.from(box.getAttribute("position").array),
    Array.from(box.getAttribute("uv").array),
    new Array<number>(count).fill(ZONE.top),
    Array.from({ length: count }, () => [column, column, 1, 0]).flat(),
    new Array<number>(count).fill(1),
    new Array<number>(count * 3).fill(1),
    Array.from(box.getIndex()!.array),
  );
  box.dispose();
  return geometry;
}

export function partGeometry(part: CrowdPart, detail: "near" | "far" = "near"): BufferGeometry {
  const file = detail === "far" ? (`${part}_far` as const) : part;
  const root = modelNode(file, file);
  if (!root) return part === CROWD_BODY ? standIn(0) : emptyPartGeometry();
  let proto = cachedParts.get(root);
  if (!proto) {
    proto = skinnedFigure(root, 0);
    cachedParts.set(root, proto);
  }
  return proto.clone();
}

function emptyPartGeometry(): BufferGeometry {
  return figureAttributes([], [], [], [], [], [], []);
}

export function assembledFigureGeometry(
  variant: number,
  headwearColour: number,
  detail: "near" | "far" = "near",
  face: CrowdFace = CROWD_FACES[0],
): BufferGeometry {
  const outfit = crowdOutfit(variant);
  const parts = [
    partGeometry(CROWD_BODY, detail),
    partGeometry(face, detail),
    partGeometry(outfit.top, detail),
    partGeometry(outfit.bottom, detail),
    partGeometry(outfit.headwear, detail),
  ];
  const hw = parts[4]!;
  const zone = hw.getAttribute("zone");
  const col = hw.getAttribute("color");
  if (zone && col) {
    colour.setHex(headwearColour);
    for (let i = 0; i < zone.count; i++) {
      if (zone.getX(i) === ZONE.top) {
        col.setXYZ(i, col.getX(i) * colour.r, col.getY(i) * colour.g, col.getZ(i) * colour.b);
        zone.setX(i, ZONE.detail);
      }
    }
  }
  const nonEmpty = parts.filter((geometry) => geometry.getAttribute("position").count > 0);
  const merged = nonEmpty.length > 0 ? mergeGeometries(nonEmpty, false) : standIn(0);
  for (const geometry of parts) geometry.dispose();
  merged.boundingSphere = REACH.clone();
  return merged;
}

export function warmFigureGeometries(): void {
  for (const part of CROWD_PARTS) {
    for (const file of [part, `${part}_far`] as const) {
      const root = modelNode(file, file);
      if (root && !cachedParts.has(root)) {
        cachedParts.set(root, skinnedFigure(root, 0));
      }
    }
  }
}

export function customerRingGeometry(): BufferGeometry {
  const ring = new RingGeometry(PICKUP_VISUAL_RADIUS - 0.55, PICKUP_VISUAL_RADIUS, 40);
  ring.rotateX(-Math.PI / 2);
  return ring;
}
