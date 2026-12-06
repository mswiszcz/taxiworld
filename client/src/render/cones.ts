import { BufferGeometry, type ColorRepresentation, type Object3D } from "three";
import { closureMaterial, type ClosureModel } from "./closures.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import { bakeSingle } from "./modelBake.ts";

const CONE_MODEL: ClosureModel = "traffic_cone";

export interface PlacedCone {
  x: number;
  y: number;
  z: number;
  scale: number;
  tint: ColorRepresentation;
}

export class Cones {
  private readonly geometry: BufferGeometry;
  private readonly material = closureMaterial();
  private readonly layer: InstanceLayer;

  constructor(parent: Object3D, models: ReadonlyMap<string, Object3D>, shadows: boolean) {
    const model = models.get(CONE_MODEL);
    this.geometry = model ? bakeSingle(model) : new BufferGeometry();
    this.layer = new InstanceLayer(parent, this.geometry, this.material, {
      castShadow: shadows,
      receiveShadow: true,
      colored: true,
    });
  }

  draw(cones: readonly PlacedCone[]): void {
    this.layer.begin();
    for (const { x, y, z, scale, tint } of cones) this.layer.push(x, z, -y, 0, scale, tint);
    this.layer.end();
  }

  dispose(): void {
    this.layer.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
