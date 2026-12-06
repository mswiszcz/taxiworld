import { Color, InstancedMesh, Matrix4, type BufferGeometry, type Object3D } from "three";
import { InstanceLayer } from "./instanceLayer.ts";
import { PEDESTRIAN_VARIANTS, pedestrianFigure } from "./models/people.ts";
import { tintMaterial } from "./models/tint.ts";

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

export const PASSENGER_HIP = 0.78;
export const PASSENGER_SHOULDER = 1.36;
export const PASSENGER_HEIGHT = 2.06;

const figures = new Map<number, BufferGeometry>();

function seatedGeometry(standing: BufferGeometry): BufferGeometry {
  const position = standing.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    position.setY(i, Math.max(position.getY(i), PASSENGER_HIP));
  }
  standing.computeBoundingSphere();
  return standing;
}

function figureGeometry(customerId: number): BufferGeometry {
  const variant = customerId % PEDESTRIAN_VARIANTS;
  let geometry = figures.get(variant);
  if (!geometry) {
    geometry = seatedGeometry(pedestrianFigure(variant));
    figures.set(variant, geometry);
  }
  return geometry;
}

export function passengerFigure(passenger: Passenger): InstancedMesh {
  const figure = new InstancedMesh(figureGeometry(passenger.customerId), tintMaterial, 1);
  figure.name = "passenger";
  figure.setColorAt(0, new Color(passenger.tint));
  figure.castShadow = true;
  return figure;
}

export class SeatedPassengers {
  private readonly layers = new Map<number, InstanceLayer>();
  private readonly matrix = new Matrix4();

  constructor(private readonly parent: Object3D) {}

  begin(): void {
    for (const layer of this.layers.values()) layer.begin();
  }

  push(cab: Matrix4, seat: Matrix4, passenger: Passenger): void {
    const variant = passenger.customerId % PEDESTRIAN_VARIANTS;
    let layer = this.layers.get(variant);
    if (!layer) {
      layer = new InstanceLayer(this.parent, figureGeometry(variant), tintMaterial, {
        colored: true,
        castShadow: true,
      });
      layer.begin();
      this.layers.set(variant, layer);
    }
    layer.pushMatrix(this.matrix.multiplyMatrices(cab, seat), passenger.tint);
  }

  end(): void {
    for (const layer of this.layers.values()) layer.end();
  }

  dispose(): void {
    for (const layer of this.layers.values()) layer.dispose();
    this.layers.clear();
  }
}
