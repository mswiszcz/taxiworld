import {
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  type Object3D,
} from "three";
import { idleMotion, motionRows } from "./crowdMotion.ts";
import { dressed, figureLayer } from "./figures.ts";
import type { InstanceLayer, PoseRows, ZoneColours } from "./instanceLayer.ts";
import { crowdDepthMaterial, crowdMaterial } from "./models/crowdMaterial.ts";
import { crowdRig } from "./models/crowdRig.ts";
import { PEDESTRIAN_VARIANTS, figureGeometry } from "./models/people.ts";

export interface Passenger {
  customerId: number;
  tint: string;
}

export class Riders {
  private readonly seats = new Map<number, Passenger>();

  board(net: number, passenger: Passenger): void {
    this.seats.set(net, passenger);
  }

  peek(net: number): Passenger | undefined {
    return this.seats.get(net);
  }

  leave(net: number): Passenger | undefined {
    const passenger = this.peek(net);
    this.seats.delete(net);
    return passenger;
  }

  poach(victim: number, attacker: number, fallback: Passenger): Passenger {
    const passenger = this.leave(victim) ?? fallback;
    this.seats.set(attacker, passenger);
    return passenger;
  }

  clear(): void {
    this.seats.clear();
  }

  seated(net: number, hasFare: boolean, jumping: ReadonlySet<number>): Passenger | undefined {
    const passenger = this.seats.get(net);
    return passenger && hasFare && !jumping.has(passenger.customerId) ? passenger : undefined;
  }
}

export const PASSENGER_HIP = 0.66;
export const PASSENGER_SHOULDER = 1.18;
export const PASSENGER_HEIGHT = 1.75;

const figures = new Map<number, BufferGeometry>();

function seatedView(customerId: number): BufferGeometry {
  const variant = customerId % PEDESTRIAN_VARIANTS;
  let geometry = figures.get(variant);
  if (!geometry) {
    geometry = figureGeometry(variant);
    figures.set(variant, geometry);
  }
  const view = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    view.setAttribute(name, attribute);
  }
  view.setIndex(geometry.getIndex());
  view.boundingSphere = geometry.boundingSphere;
  return view;
}

function seatedRows(): PoseRows {
  return motionRows(crowdRig().table, { ...idleMotion(), clip: "sit" });
}

function colours(passenger: Passenger): ZoneColours {
  return dressed(passenger.customerId, passenger.customerId, passenger.tint, {
    skin: 0,
    hair: 0,
    top: 0,
    bottom: 0,
  });
}

export function passengerFigure(passenger: Passenger): InstancedMesh {
  const geometry = seatedView(passenger.customerId);
  const { skin, hair, top, bottom } = colours(passenger);
  const { a, b, mix } = seatedRows();
  geometry.setAttribute(
    "zones",
    new InstancedBufferAttribute(new Float32Array([skin, hair, top, bottom]), 4),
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
  private readonly seats = new Map<number, SeatLayer>();
  private readonly matrix = new Matrix4();
  private readonly rows = seatedRows();

  constructor(private readonly parent: Object3D) {}

  begin(): void {
    for (const { layer } of this.seats.values()) layer.begin();
  }

  push(cab: Matrix4, seat: Matrix4, passenger: Passenger): void {
    const variant = passenger.customerId % PEDESTRIAN_VARIANTS;
    let seated = this.seats.get(variant);
    if (!seated) {
      const geometry = seatedView(variant);
      const layer = figureLayer(this.parent, geometry, { cast: true });
      layer.begin();
      seated = { geometry, layer };
      this.seats.set(variant, seated);
    }
    seated.layer.pushZoned(this.matrix.multiplyMatrices(cab, seat), colours(passenger), this.rows);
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
