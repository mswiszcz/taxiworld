import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CityEvent, Vec2 } from "@taxiworld/shared";
import {
  collapseSite,
  protestCrowd,
  roadworksPatch,
  type CollapseSite,
  type RoadworksPatch,
} from "./eventLayout.ts";
import { PEDESTRIAN_VARIANTS, SHIRT_HEX, pedestrianFigure } from "./models/people.ts";

export interface EventDressing {
  solid: BufferGeometry | undefined;
  ground: BufferGeometry | undefined;
}

export const DECAL_LIFT = 0.03;
const RIM_RISE = 0.04;
const PLACARD_HEX = ["#ff4d4d", "#ffd23f", "#3ba3ff", "#f5f5f5"] as const;
const STICK_HEX = "#8a6a45";
const RUBBLE_HEX = ["#6d6b74", "#a8a39a", "#6e5640"] as const;
const FLOOR_HEX = "#11181d";
const WALL_HEX = "#3b2f27";
const RIM_INNER_HEX = "#b3aea4";
const RIM_OUTER_HEX = "#8b877f";
const PATCH_HEX = ["#4a4743", "#56524c"] as const;
const PLUME_HEIGHT = 3.2;
const JET_HEX = "#8fd0ff";
const CROWN_HEX = "#d8f1ff";
const SLAB_THICKNESS = 0.22;
const SLAB_DEPTH = 1.1;
const SLAB_LIFT = 0.08;
const UP = new Vector3(0, 1, 0);

export function eventDressing(
  events: readonly CityEvent[],
  figureCap: number,
  surfaceAt: (x: number, y: number) => number,
): EventDressing {
  const solids: BufferGeometry[] = [];
  const ground = new GroundPaint((x, y) => surfaceAt(x, y) + DECAL_LIFT);
  const kit = new SolidKit();
  for (const event of events) {
    if (event.kind === "protest") {
      for (const figure of protestCrowd(event, figureCap)) {
        const [x, y] = figure.position;
        const at = kit.place(x, surfaceAt(x, y), y, figure.yaw);
        solids.push(kit.figure(figure.variant, figure.look).applyMatrix4(at));
        if (figure.placard !== undefined) {
          solids.push(kit.placard(figure.placard).applyMatrix4(at));
        }
      }
    } else if (event.kind === "collapse") {
      const site = collapseSite(event);
      ground.hole(site);
      const [cx, cy] = site.centre;
      solids.push(kit.plume().applyMatrix4(kit.place(cx, surfaceAt(cx, cy), cy, 0)));
      for (const {
        position: [x, y],
        size,
        yaw,
        tone,
      } of site.rubble) {
        solids.push(kit.rubble(size, tone).applyMatrix4(kit.place(x, surfaceAt(x, y), y, yaw)));
      }
      for (const {
        position: [x, y],
        yaw,
        length,
        tilt,
      } of site.slabs) {
        solids.push(kit.slab(length, tilt).applyMatrix4(kit.place(x, surfaceAt(x, y), y, yaw)));
      }
    } else {
      const patch = roadworksPatch(event);
      if (patch) ground.patch(patch);
    }
  }
  kit.dispose();
  return { solid: merged(solids), ground: ground.geometry() };
}

function merged(parts: BufferGeometry[]): BufferGeometry | undefined {
  if (parts.length === 0) return undefined;
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  geometry?.computeBoundingSphere();
  return geometry ?? undefined;
}

function painted(source: BufferGeometry, hex: string): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  if (geometry !== source) source.dispose();
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== "position") geometry.deleteAttribute(name);
  }
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  const color = new Color(hex);
  for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setAttribute("ao", new BufferAttribute(new Float32Array(count).fill(1), 1));
  return geometry;
}

class SolidKit {
  private readonly figures = new Map<number, BufferGeometry>();
  private readonly placards = PLACARD_HEX.map((hex) => {
    const stick = painted(new BoxGeometry(0.05, 1.35, 0.05).translate(0.12, 1.5, 0.32), STICK_HEX);
    const board = painted(new BoxGeometry(0.04, 0.55, 0.8).translate(0.12, 2.3, 0.32), hex);
    const placard = mergeGeometries([stick, board], false)!;
    stick.dispose();
    board.dispose();
    return placard;
  });
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly one = new Vector3(1, 1, 1);

  place(x: number, height: number, y: number, yaw: number): Matrix4 {
    return this.matrix.compose(
      new Vector3(x, height, -y),
      this.rotation.setFromAxisAngle(UP, yaw),
      this.one,
    );
  }

  figure(variant: number, look: number): BufferGeometry {
    const shirt = new Color(SHIRT_HEX[look % SHIRT_HEX.length]);
    const key = (variant % PEDESTRIAN_VARIANTS) * SHIRT_HEX.length + (look % SHIRT_HEX.length);
    let geometry = this.figures.get(key);
    if (!geometry) {
      geometry = shirted(pedestrianFigure(variant), shirt);
      this.figures.set(key, geometry);
    }
    return geometry.clone();
  }

  placard(colour: number): BufferGeometry {
    return this.placards[colour % this.placards.length]!.clone();
  }

  rubble(size: number, tone: number): BufferGeometry {
    return painted(
      new IcosahedronGeometry(1, 0).scale(size, size * 0.55, size * 0.8),
      RUBBLE_HEX[tone % RUBBLE_HEX.length]!,
    );
  }

  slab(length: number, tilt: number): BufferGeometry {
    return painted(
      new BoxGeometry(length, SLAB_THICKNESS, SLAB_DEPTH).rotateX(-tilt).translate(0, SLAB_LIFT, 0),
      RUBBLE_HEX[0],
    );
  }

  plume(): BufferGeometry {
    const jet = painted(
      new CylinderGeometry(0.3, 0.5, PLUME_HEIGHT, 7).translate(0, PLUME_HEIGHT / 2, 0),
      JET_HEX,
    );
    const crown = painted(
      new IcosahedronGeometry(0.9, 0).scale(1, 0.55, 1).translate(0, PLUME_HEIGHT, 0),
      CROWN_HEX,
    );
    const plume = mergeGeometries([jet, crown], false)!;
    jet.dispose();
    crown.dispose();
    return plume;
  }

  dispose(): void {
    for (const geometry of [...this.figures.values(), ...this.placards]) geometry.dispose();
  }
}

function shirted(source: BufferGeometry, shirt: Color): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  source.dispose();
  const color = geometry.getAttribute("color");
  const tint = geometry.getAttribute("tint");
  for (let i = 0; i < color.count; i++) {
    const share = tint.getX(i);
    color.setXYZ(
      i,
      color.getX(i) * (1 - share + share * shirt.r),
      color.getY(i) * (1 - share + share * shirt.g),
      color.getZ(i) * (1 - share + share * shirt.b),
    );
  }
  for (const name of Object.keys(geometry.attributes)) {
    if (!["position", "color", "ao"].includes(name)) geometry.deleteAttribute(name);
  }
  return geometry;
}

class GroundPaint {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly color = new Color();

  constructor(private readonly heightAt: (x: number, y: number) => number) {}

  hole({ centre, floor, hole, rim }: CollapseSite): void {
    const floorColor = new Color(FLOOR_HEX);
    for (let i = 0; i < floor.length; i++) {
      const next = (i + 1) % floor.length;
      this.triangle(
        [centre, floorColor, 0],
        [floor[i]!, floorColor, 0],
        [floor[next]!, floorColor, 0],
      );
    }
    this.band(floor, hole, [FLOOR_HEX, 0], [WALL_HEX, 0]);
    this.band(hole, rim, [RIM_INNER_HEX, RIM_RISE], [RIM_OUTER_HEX, 0]);
  }

  patch({ inner, outer }: RoadworksPatch): void {
    for (let k = 1; k < inner.length; k++) {
      const shade = new Color(PATCH_HEX[k % PATCH_HEX.length]);
      this.quad(
        [inner[k - 1]!, shade, 0],
        [outer[k - 1]!, shade, 0],
        [outer[k]!, shade, 0],
        [inner[k]!, shade, 0],
      );
    }
  }

  geometry(): BufferGeometry | undefined {
    if (this.positions.length === 0) return undefined;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  private band(
    inner: readonly Vec2[],
    outer: readonly Vec2[],
    [innerHex, innerRise]: [string, number],
    [outerHex, outerRise]: [string, number],
  ): void {
    const innerColor = new Color(innerHex);
    const outerColor = new Color(outerHex);
    for (let i = 0; i < inner.length; i++) {
      const next = (i + 1) % inner.length;
      this.quad(
        [inner[i]!, innerColor, innerRise],
        [outer[i]!, outerColor, outerRise],
        [outer[next]!, outerColor, outerRise],
        [inner[next]!, innerColor, innerRise],
      );
    }
  }

  private quad(a: Corner, b: Corner, c: Corner, d: Corner): void {
    this.triangle(a, b, c);
    this.triangle(a, c, d);
  }

  private triangle(a: Corner, b: Corner, c: Corner): void {
    const [[ax, ay], [bx, by], [cx, cy]] = [a[0], b[0], c[0]];
    const clockwise = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0;
    for (const [[x, y], color, rise] of clockwise ? [a, c, b] : [a, b, c]) {
      this.positions.push(x, this.heightAt(x, y) + rise, -y);
      this.color.copy(color).toArray(this.colors, this.colors.length);
    }
  }
}

type Corner = [Vec2, Color, number];
