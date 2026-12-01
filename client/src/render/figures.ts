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
const ARM_SWING = 0.8;

interface VariantLayers {
  parts: PedestrianParts;
  body: InstanceLayer;
  armLeft: InstanceLayer;
  armRight: InstanceLayer;
  whole: InstanceLayer;
  legs: InstanceLayer;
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
        legs: layer(parts.leg, true),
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
    this.compose(figure, figure.lift);
    v.body.pushMatrix(this.base, figure.tint);
    const swing = figure.stride * ARM_SWING;
    this.pushLimb(v.armLeft, v.parts.shoulderLeft, figure.armLeft, -swing, figure.tint);
    this.pushLimb(v.armRight, v.parts.shoulderRight, -figure.armRight, swing, figure.tint);
    this.pushLimb(v.legs, v.parts.hipLeft, 0, figure.stride, figure.tint);
    this.pushLimb(v.legs, v.parts.hipRight, 0, -figure.stride, figure.tint);
  }

  pushStill(figure: Omit<Figure, keyof FigurePose>): void {
    const v = this.variants[figure.variant % PEDESTRIAN_VARIANTS]!;
    this.compose(figure, 0);
    v.whole.pushMatrix(this.base, figure.tint);
  }

  dispose(): void {
    for (const v of this.variants) {
      for (const layer of this.layers(v)) layer.dispose();
      const { body, armLeft, armRight, whole, leg } = v.parts;
      for (const geometry of [body, armLeft, armRight, whole, leg]) {
        geometry.dispose();
      }
    }
  }

  private layers(v: VariantLayers): InstanceLayer[] {
    return [v.body, v.armLeft, v.armRight, v.whole, v.legs];
  }

  private compose(figure: { x: number; y: number; z: number; yaw: number }, lift: number): void {
    this.position.set(figure.x, figure.z + lift, -figure.y);
    this.rotation.setFromAxisAngle(UP, figure.yaw);
    this.base.compose(this.position, this.rotation, this.one);
  }

  private pushLimb(
    layer: InstanceLayer,
    joint: Vector3,
    raise: number,
    swing: number,
    tint: ColorRepresentation,
  ): void {
    this.joint.makeTranslation(joint.x, joint.y, joint.z).premultiply(this.base);
    this.joint.multiply(this.swing.makeRotationZ(swing));
    this.joint.multiply(this.swing.makeRotationX(raise));
    layer.pushMatrix(this.joint, tint);
  }
}
