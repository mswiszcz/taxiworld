import { Matrix4, Quaternion, Vector3, type ColorRepresentation, type Object3D } from "three";
import type { FigurePose } from "./crowdMood.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import { PEDESTRIAN_VARIANTS, pedestrianParts, type PedestrianParts } from "./models/people.ts";
import { tintMaterial } from "./models/tint.ts";

export interface Figure extends FigurePose {
  variant: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tint: ColorRepresentation;
}

const UP = new Vector3(0, 1, 0);

interface VariantLayers {
  parts: PedestrianParts;
  body: InstanceLayer;
  armLeft: InstanceLayer;
  armRight: InstanceLayer;
  whole: InstanceLayer;
}

export class Figures {
  private readonly variants: VariantLayers[];
  private readonly base = new Matrix4();
  private readonly joint = new Matrix4();
  private readonly swing = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly one = new Vector3(1, 1, 1);

  constructor(parent: Object3D) {
    this.variants = Array.from({ length: PEDESTRIAN_VARIANTS }, (_, variant) => {
      const parts = pedestrianParts(variant);
      const layer = (geometry: PedestrianParts["body"], castShadow: boolean) =>
        new InstanceLayer(parent, geometry, tintMaterial, { colored: true, castShadow });
      return {
        parts,
        body: layer(parts.body, true),
        armLeft: layer(parts.armLeft, false),
        armRight: layer(parts.armRight, false),
        whole: layer(parts.whole, false),
      };
    });
  }

  get drawn(): number {
    return this.variants.reduce((total, v) => total + v.body.drawn + v.whole.drawn, 0);
  }

  begin(): void {
    for (const v of this.variants) for (const layer of this.layers(v)) layer.begin();
  }

  end(): void {
    for (const v of this.variants) for (const layer of this.layers(v)) layer.end();
  }

  push(figure: Figure): void {
    const v = this.variants[figure.variant % PEDESTRIAN_VARIANTS]!;
    this.compose(figure);
    v.body.pushMatrix(this.base, figure.tint);
    this.pushArm(v.armLeft, v.parts.shoulderLeft, figure.armLeft, figure.tint);
    this.pushArm(v.armRight, v.parts.shoulderRight, -figure.armRight, figure.tint);
  }

  pushStill(figure: Omit<Figure, keyof FigurePose>): void {
    const v = this.variants[figure.variant % PEDESTRIAN_VARIANTS]!;
    this.compose({ ...figure, lift: 0 });
    v.whole.pushMatrix(this.base, figure.tint);
  }

  dispose(): void {
    for (const v of this.variants) {
      for (const layer of this.layers(v)) layer.dispose();
      for (const geometry of [v.parts.body, v.parts.armLeft, v.parts.armRight, v.parts.whole]) {
        geometry.dispose();
      }
    }
  }

  private layers(v: VariantLayers): InstanceLayer[] {
    return [v.body, v.armLeft, v.armRight, v.whole];
  }

  private compose(figure: { x: number; y: number; z: number; yaw: number; lift: number }): void {
    this.position.set(figure.x, figure.z + figure.lift, -figure.y);
    this.rotation.setFromAxisAngle(UP, figure.yaw);
    this.base.compose(this.position, this.rotation, this.one);
  }

  private pushArm(
    layer: InstanceLayer,
    shoulder: Vector3,
    angle: number,
    tint: ColorRepresentation,
  ): void {
    this.joint.makeTranslation(shoulder.x, shoulder.y, shoulder.z);
    this.swing.makeRotationX(angle);
    this.joint.premultiply(this.base).multiply(this.swing);
    layer.pushMatrix(this.joint, tint);
  }
}
