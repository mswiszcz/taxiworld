import {
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  type Object3D,
} from "three";
import { CAB_SEATS, GROUP } from "@taxiworld/shared";
import { idleMotion, motionRows } from "./crowdMotion.ts";
import { dressed, figureLayer } from "./figures.ts";
import type { InstanceLayer, PoseRows } from "./instanceLayer.ts";
import { crowdDepthMaterial, crowdMaterial } from "./models/crowdMaterial.ts";
import { crowdRig } from "./models/crowdRig.ts";
import { CROWD_BODY, CROWD_FACES, type CrowdPart } from "./models/library.ts";
import {
  PEDESTRIAN_VARIANTS,
  assembledFigureGeometry,
  crowdOutfit,
  partGeometry,
  type PersonColours,
} from "./models/people.ts";

export interface Passenger {
  customerId: number;
  tint: string;
}

export type Seating = readonly (Passenger | undefined)[];

const RIDER_ID_STRIDE = 1_000_003;

export function riderIds(customerId: number, stops: number): number[] {
  const count = Math.max(1, Math.min(GROUP.maxStops, Math.floor(stops) || 1));
  return Array.from({ length: count }, (_, seat) => customerId + seat * RIDER_ID_STRIDE);
}

function fareKey(customerId: number): number {
  return ((customerId % RIDER_ID_STRIDE) + RIDER_ID_STRIDE) % RIDER_ID_STRIDE;
}

export class Riders {
  private readonly seats = new Map<number, Passenger[][]>();

  board(net: number, passengers: Passenger[]): void {
    this.seats.set(net, passengers.length > 0 ? [[...passengers]] : []);
  }

  aboard(net: number): number {
    const groups = this.seats.get(net);
    if (!groups) return 0;
    let total = 0;
    for (const group of groups) total += group.length;
    return total;
  }

  leave(net: number, count = Infinity): Passenger[] {
    const groups = this.seats.get(net);
    if (!groups || groups.length === 0) return [];
    const leaving: Passenger[] = [];
    let remaining = count;
    while (remaining > 0 && groups.length > 0) {
      const group = groups[0]!;
      const take = Math.min(group.length, remaining);
      leaving.push(...group.splice(group.length - take, take));
      remaining -= take;
      if (group.length === 0) groups.shift();
    }
    if (groups.length === 0) this.seats.delete(net);
    return leaving;
  }

  leaveActive(net: number): Passenger[] {
    const groups = this.seats.get(net);
    if (!groups || groups.length === 0) return [];
    const leaving = groups.shift()!;
    if (groups.length === 0) this.seats.delete(net);
    return leaving;
  }

  poach(victim: number, attacker: number, fallback: Passenger, instant = true): Passenger[] {
    const groups = this.seats.get(victim);
    let moved: Passenger[] = [];
    if (groups && groups.length > 0) {
      const targetKey = fareKey(fallback.customerId);
      const match = groups.findIndex((group) =>
        group.some((rider) => fareKey(rider.customerId) === targetKey),
      );
      moved = match !== -1 ? groups.splice(match, 1)[0]! : groups.pop()!;
      if (groups.length === 0) this.seats.delete(victim);
    }
    const passengers = moved.length > 0 ? moved : [fallback];
    if (instant) {
      const existing = this.seats.get(attacker) ?? [];
      const room = Math.max(0, CAB_SEATS - this.aboard(attacker));
      const added = passengers.slice(0, room);
      if (added.length > 0) this.seats.set(attacker, [...existing, added]);
    }
    return passengers;
  }

  clear(): void {
    this.seats.clear();
  }

  seated(net: number, hasFare: boolean, jumping: ReadonlySet<number>): Seating {
    if (!hasFare) return [];
    const groups = this.seats.get(net);
    if (!groups) return [];
    const result: (Passenger | undefined)[] = [];
    for (const group of groups) {
      for (const passenger of group) {
        result.push(jumping.has(passenger.customerId) ? undefined : passenger);
      }
    }
    return result;
  }
}

function seatedRows(): PoseRows {
  return motionRows(crowdRig().table, { ...idleMotion(), clip: "sit" });
}

function colours(passenger: Passenger, target: PersonColours): PersonColours {
  return dressed(passenger.customerId, passenger.customerId, passenger.tint, target);
}

export function passengerFigure(passenger: Passenger): InstancedMesh {
  const c = colours(passenger, {
    skin: 0,
    hair: 0,
    top: 0,
    bottom: 0,
    headwear: 0,
    face: CROWD_FACES[0],
  });
  const geometry = assembledFigureGeometry(
    passenger.customerId % PEDESTRIAN_VARIANTS,
    c.headwear,
    "near",
    c.face,
  );
  const { a, b, mix } = seatedRows();
  geometry.setAttribute(
    "zones",
    new InstancedBufferAttribute(new Float32Array([c.skin, c.hair, c.top, c.bottom]), 4),
  );
  geometry.setAttribute("motion", new InstancedBufferAttribute(new Float32Array([a, b, mix]), 3));
  const figure = new InstancedMesh(geometry, crowdMaterial, 1);
  figure.name = "passenger";
  figure.castShadow = true;
  figure.customDepthMaterial = crowdDepthMaterial;
  figure.addEventListener("dispose", () => geometry.dispose());
  return figure;
}

interface SeatLayer {
  geometry: BufferGeometry;
  layer: InstanceLayer;
}

export class SeatedPassengers {
  private readonly seats = new Map<CrowdPart, SeatLayer>();
  private readonly matrix = new Matrix4();
  private readonly rows = seatedRows();
  private readonly bodyColours: PersonColours = {
    skin: 0,
    hair: 0,
    top: 0,
    bottom: 0,
    headwear: 0,
    face: CROWD_FACES[0],
  };
  private readonly headwearColours: PersonColours = {
    skin: 0,
    hair: 0,
    top: 0,
    bottom: 0,
    headwear: 0,
    face: CROWD_FACES[0],
  };

  constructor(private readonly parent: Object3D) {}

  begin(): void {
    for (const { layer } of this.seats.values()) layer.begin();
  }

  private partLayer(part: CrowdPart): SeatLayer {
    let seated = this.seats.get(part);
    if (!seated) {
      const geometry = partGeometry(part);
      const layer = figureLayer(this.parent, geometry, { cast: true }, part);
      layer.begin();
      seated = { geometry, layer };
      this.seats.set(part, seated);
    }
    return seated;
  }

  push(cab: Matrix4, seat: Matrix4, passenger: Passenger): void {
    const outfit = crowdOutfit(passenger.customerId % PEDESTRIAN_VARIANTS);
    const c = colours(passenger, this.bodyColours);
    this.headwearColours.skin = c.skin;
    this.headwearColours.hair = c.hair;
    this.headwearColours.top = c.headwear;
    this.headwearColours.bottom = c.bottom;
    this.matrix.multiplyMatrices(cab, seat);
    this.partLayer(CROWD_BODY).layer.pushZoned(this.matrix, c, this.rows);
    this.partLayer(c.face).layer.pushZoned(this.matrix, c, this.rows);
    this.partLayer(outfit.top).layer.pushZoned(this.matrix, c, this.rows);
    this.partLayer(outfit.bottom).layer.pushZoned(this.matrix, c, this.rows);
    this.partLayer(outfit.headwear).layer.pushZoned(this.matrix, this.headwearColours, this.rows);
  }

  end(): void {
    for (const { layer } of this.seats.values()) layer.end();
  }

  dispose(): void {
    for (const { geometry, layer } of this.seats.values()) {
      layer.dispose();
      geometry.dispose();
    }
    this.seats.clear();
  }
}
