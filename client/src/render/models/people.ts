import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  RingGeometry,
  SkinnedMesh,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HAIR_COLORS, SKIN_TONES, mulberry32, type CustomerColor } from "@taxiworld/shared";
import type { ZoneColours } from "../instanceLayer.ts";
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
const ARM_HANG = 0.12;
const WELD = 1e-4;
const THIGH = /^thigh_/;
const FORWARD = new Vector3(1, 0, 0);
const STAND_IN = { depth: 0.3, height: 1.75, width: 0.5 } as const;

export interface FigureParts {
  body: BufferGeometry;
  armLeft: BufferGeometry;
  armRight: BufferGeometry;
  legLeft: BufferGeometry;
  legRight: BufferGeometry;
  shoulderLeft: Vector3;
  shoulderRight: Vector3;
  hipLeft: Vector3;
  hipRight: Vector3;
}

type Limb = "armLeft" | "armRight" | "legLeft" | "legRight";
type Part = Limb | "body";

const LIMB_OF_BONE: Record<string, Limb> = {
  upper_arm_l: "armLeft",
  forearm_l: "armLeft",
  hand_l: "armLeft",
  upper_arm_r: "armRight",
  forearm_r: "armRight",
  hand_r: "armRight",
  thigh_l: "legLeft",
  shin_l: "legLeft",
  foot_l: "legLeft",
  thigh_r: "legRight",
  shin_r: "legRight",
  foot_r: "legRight",
};

const colour = new Color();
const people = new Map<number, ZoneColours>();

export function packedColour(hex: string): number {
  return colour.set(hex).getHex();
}

function picked(palette: readonly string[], random: () => number): number {
  return packedColour(palette[Math.floor(random() * palette.length)]!);
}

export function dressedPerson(look: number, own: OwnColours | undefined): ZoneColours {
  const random = mulberry32(look);
  const person = {
    skin: picked(SKIN_TONES, random),
    hair: picked(NATURAL_HAIR, random),
    top: picked(TOP_HEX, random),
    bottom: picked(BOTTOM_HEX, random),
  };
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

class PartBuilder {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly zones: number[] = [];

  add(position: Vector3, u: number, v: number, zone: number): void {
    this.positions.push(position.x, position.y, position.z);
    this.uvs.push(u, v);
    this.zones.push(zone);
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(this.uvs), 2));
    geometry.setAttribute("zone", new BufferAttribute(new Float32Array(this.zones), 1));
    return geometry;
  }
}

function zoneOf(material: Material | Material[]): number {
  const name = Array.isArray(material) ? "" : material.name;
  return name in ZONE ? ZONE[name as keyof typeof ZONE] : ZONE.detail;
}

function jointIn(root: Object3D, name: string): Vector3 {
  const joint = root.getObjectByName(name);
  if (!joint) throw new Error(`Crowd figure "${root.name}" has no ${name} bone`);
  return root.worldToLocal(joint.getWorldPosition(new Vector3()));
}

function dominantBone(mesh: SkinnedMesh, corners: readonly number[]): string {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const weights = new Map<number, number>();
  for (const corner of corners) {
    for (let k = 0; k < 4; k++) {
      const bone = skinIndex!.getComponent(corner, k);
      weights.set(bone, (weights.get(bone) ?? 0) + skinWeight!.getComponent(corner, k));
    }
  }
  let best = 0;
  for (const [bone, weight] of weights) if (weight > (weights.get(best) ?? 0)) best = bone;
  return mesh.skeleton.bones[best]?.name ?? "";
}

interface Cut {
  limb: Limb | undefined;
  lower: boolean;
  zone: number;
  corners: { at: Vector3; u: number; v: number }[];
}

function edgeKeys({ corners }: Cut): string[] {
  const keys = corners.map(({ at }) =>
    at
      .toArray()
      .map((value) => Math.round(value / WELD))
      .join(","),
  );
  return keys.map((key, k) => [key, keys[(k + 1) % 3]!].sort().join("|"));
}

function legBridges(cuts: readonly Cut[]): Set<Cut> {
  const legs = cuts.filter(({ limb }) => limb === "legLeft" || limb === "legRight");
  const group = new Map<Cut, Cut>(legs.map((cut) => [cut, cut]));
  const find = (cut: Cut): Cut => {
    let top = cut;
    while (group.get(top) !== top) top = group.get(top)!;
    group.set(cut, top);
    return top;
  };
  const byEdge = new Map<string, Cut>();
  for (const cut of legs) {
    for (const key of edgeKeys(cut)) {
      const neighbour = byEdge.get(key);
      if (neighbour) group.set(find(cut), find(neighbour));
      else byEdge.set(key, cut);
    }
  }
  const sides = new Map<Cut, Set<Limb>>();
  const grounded = new Set<Cut>();
  for (const cut of legs) {
    const top = find(cut);
    sides.set(top, (sides.get(top) ?? new Set()).add(cut.limb!));
    if (cut.lower) grounded.add(top);
  }
  return new Set(legs.filter((cut) => sides.get(find(cut))!.size > 1 || !grounded.has(find(cut))));
}

function hangAngle(shoulder: Vector3, hand: Vector3): number {
  const held = Math.atan2(hand.z - shoulder.z, shoulder.y - hand.y);
  return held - Math.sign(held) * Math.min(Math.abs(held), ARM_HANG);
}

export function cutFigure(root: Object3D): FigureParts {
  root.updateWorldMatrix(true, true);
  const joints = {
    armLeft: jointIn(root, "upper_arm_l"),
    armRight: jointIn(root, "upper_arm_r"),
    legLeft: jointIn(root, "thigh_l"),
    legRight: jointIn(root, "thigh_r"),
  };
  const builders: Record<Part, PartBuilder> = {
    body: new PartBuilder(),
    armLeft: new PartBuilder(),
    armRight: new PartBuilder(),
    legLeft: new PartBuilder(),
    legRight: new PartBuilder(),
  };
  const hang = {
    armLeft: hangAngle(joints.armLeft, jointIn(root, "hand_l")),
    armRight: hangAngle(joints.armRight, jointIn(root, "hand_r")),
    legLeft: 0,
    legRight: 0,
  };
  const point = new Vector3();
  const corner = [0];
  const cuts: Cut[] = [];
  root.traverse((object) => {
    if (!(object instanceof SkinnedMesh)) return;
    const { index, attributes } = object.geometry as BufferGeometry;
    const zone = zoneOf(object.material);
    const corners = [0, 0, 0];
    const count = index ? index.count : attributes.position!.count;
    for (let first = 0; first < count; first += 3) {
      for (let k = 0; k < 3; k++) corners[k] = index ? index.getX(first + k) : first + k;
      const bone = dominantBone(object, corners);
      const cut: Cut = { limb: LIMB_OF_BONE[bone], lower: !THIGH.test(bone), zone, corners: [] };
      for (corner[0] of corners) {
        root.worldToLocal(object.localToWorld(object.getVertexPosition(corner[0], point)));
        const own = LIMB_OF_BONE[dominantBone(object, corner)];
        if (own) point.sub(joints[own]).applyAxisAngle(FORWARD, hang[own]).add(joints[own]);
        cut.corners.push({
          at: point.clone(),
          u: attributes.uv!.getX(corner[0]),
          v: attributes.uv!.getY(corner[0]),
        });
      }
      cuts.push(cut);
    }
  });
  const joined = legBridges(cuts);
  for (const cut of cuts) {
    const limb = joined.has(cut) ? undefined : cut.limb;
    for (const { at, u, v } of cut.corners) {
      builders[limb ?? "body"].add(limb ? at.sub(joints[limb]) : at, u, v, cut.zone);
    }
  }
  return {
    body: builders.body.geometry(),
    armLeft: builders.armLeft.geometry(),
    armRight: builders.armRight.geometry(),
    legLeft: builders.legLeft.geometry(),
    legRight: builders.legRight.geometry(),
    shoulderLeft: joints.armLeft,
    shoulderRight: joints.armRight,
    hipLeft: joints.legLeft,
    hipRight: joints.legRight,
  };
}

export function wholeFigure(parts: FigureParts): BufferGeometry {
  const limbs = (
    [
      [parts.armLeft, parts.shoulderLeft],
      [parts.armRight, parts.shoulderRight],
      [parts.legLeft, parts.hipLeft],
      [parts.legRight, parts.hipRight],
    ] as const
  ).map(([limb, joint]) => limb.clone().translate(joint.x, joint.y, joint.z));
  const whole = mergeGeometries([parts.body, ...limbs], false);
  for (const limb of limbs) limb.dispose();
  return whole;
}

function standIn(): FigureParts {
  const { depth, height, width } = STAND_IN;
  const body = new BoxGeometry(depth, height, width).translate(0, height / 2, 0).toNonIndexed();
  body.deleteAttribute("normal");
  const count = body.getAttribute("position").count;
  body.setAttribute("zone", new BufferAttribute(new Float32Array(count).fill(ZONE.top), 1));
  const none = () => new PartBuilder().geometry();
  return {
    body,
    armLeft: none(),
    armRight: none(),
    legLeft: none(),
    legRight: none(),
    shoulderLeft: new Vector3(0, height * 0.8, -width / 2),
    shoulderRight: new Vector3(0, height * 0.8, width / 2),
    hipLeft: new Vector3(0, height * 0.45, -width / 4),
    hipRight: new Vector3(0, height * 0.45, width / 4),
  };
}

export function figureGeometries(parts: FigureParts): BufferGeometry[] {
  return [parts.body, parts.armLeft, parts.armRight, parts.legLeft, parts.legRight];
}

export function pedestrianParts(variant: number, detail: "near" | "far" = "near"): FigureParts {
  const name = CROWD_FIGURES[variant % PEDESTRIAN_VARIANTS]!;
  const file = detail === "far" ? (`${name}_far` as const) : name;
  const root = modelNode(file, file);
  return root ? cutFigure(root) : standIn();
}

export function pedestrianFigure(variant: number, detail: "near" | "far" = "near"): BufferGeometry {
  const parts = pedestrianParts(variant, detail);
  const whole = wholeFigure(parts);
  for (const part of figureGeometries(parts)) part.dispose();
  return whole;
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
